"""Inventory catalogue and immutable custody transactions."""
import datetime as dt
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Response, UploadFile, File
from pydantic import BaseModel, Field
from sqlalchemy import func, case
from .models import Audit, Event, User
from .models_ext import InventoryItem, InventoryTransaction, EventPermissionGrant, InventoryFullAccessGrant, InventoryAsset, InventoryAssetPhoto, InventoryItemPhoto
from .security import current_user, get_db, GLOBAL, check_event
from .services import row
from . import exporting as ex

router = APIRouter(prefix="/api/v1")

def has_full_inventory_access(db, u):
    return u.role in GLOBAL or db.query(InventoryFullAccessGrant).filter_by(user_id=u.id).first() is not None

def require_core(u):
    if u.role not in GLOBAL: raise HTTPException(403,"Core or Deputy Core access required")
def require_inventory_admin(db, u):
    if not has_full_inventory_access(db, u): raise HTTPException(403,"Full inventory access required")
def scoped(db,u,event_id):
    if has_full_inventory_access(db, u): return
    if not db.query(EventPermissionGrant).filter(EventPermissionGrant.user_id==u.id,EventPermissionGrant.event_id==event_id,EventPermissionGrant.permission.in_(("inventory.issue","inventory.view"))).first():
        raise HTTPException(404,"Event not found")
class ItemIn(BaseModel):
    code:str=Field(min_length=2,max_length=60); name:str=Field(min_length=2,max_length=200); category:str=Field(min_length=2,max_length=80)
    unit:str="piece"; tracking_mode:Literal["QUANTITY","SERIALIZED"]="QUANTITY"; total_quantity:int=Field(ge=0); notes:str|None=None
class GrantIn(BaseModel): user_id:str; event_id:str; permission:Literal["inventory.issue","inventory.view"]
class TxIn(BaseModel):
    item_id:str; event_id:str; action:Literal["ISSUE","RETURN","CONSUME","DAMAGE"]; quantity:int=Field(gt=0)
    event_poc_id:str|None=None; handed_by_id:str|None=None; received_by_id:str|None=None
    condition:Literal["GOOD","DAMAGED","MISSING","PARTIAL"]|None=None; note:str|None=None; happened_at:dt.datetime|None=None

@router.post("/inventory/items",status_code=201)
def create_item(b:ItemIn,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u); x=InventoryItem(**b.model_dump(),created_by=u.id); db.add(x)
    try: db.commit()
    except Exception: db.rollback(); raise HTTPException(409,"Inventory code already exists or values conflict")
    return row(x)
@router.get("/inventory/items")
def items(db=Depends(get_db),u=Depends(current_user)):
    if not has_full_inventory_access(db,u) and not db.query(EventPermissionGrant).filter_by(user_id=u.id).first(): raise HTTPException(403,"Inventory access not granted")
    out=[]
    for x in db.query(InventoryItem).filter_by(active=True).order_by(InventoryItem.category,InventoryItem.name):
        signed=db.query(func.coalesce(func.sum(InventoryTransaction.quantity * case((InventoryTransaction.action.in_(("ISSUE","CONSUME","DAMAGE")), -1), else_=1)),0)).filter_by(item_id=x.id).scalar()
        out.append({**row(x),"available_quantity":max(0,x.total_quantity+int(signed or 0)),"photo_count":db.query(func.count(InventoryItemPhoto.id)).filter_by(item_id=x.id).scalar()})
    return out
@router.post("/inventory/assets/bulk-generate", status_code=201)
def bulk_generate_assets(item_id: str, quantity: int, prefix: str | None = None, start: int = 1, digits: int = 3, condition: Literal["GOOD","DAMAGED","MISSING","UNDER_REPAIR"] = "GOOD", db=Depends(get_db), u=Depends(current_user)):
    require_inventory_admin(db,u)
    if quantity < 1 or quantity > 2000 or start < 1 or digits < 2 or digits > 8: raise HTTPException(422,"Quantity must be 1-2000, start positive and digits 2-8")
    item=db.get(InventoryItem,item_id)
    if not item or not item.active or item.tracking_mode!="SERIALIZED": raise HTTPException(422,"Choose an active serialized inventory item")
    stem=(prefix or item.code).strip().upper()
    existing={a.serial_number for a in db.query(InventoryAsset).filter_by(item_id=item_id).all()}
    serials=[f"{stem}-{n:0{digits}d}" for n in range(start,start+quantity)]
    if any(x in existing for x in serials): raise HTTPException(409,"Generated serial range overlaps existing assets. Choose a different start number.")
    db.add_all([InventoryAsset(item_id=item_id,serial_number=x,condition=condition) for x in serials])
    db.add(Audit(actor_id=u.id,action="inventory.asset.bulk_generate",entity="inventory_asset",after={"item_id":item_id,"quantity":quantity,"prefix":stem,"start":start,"condition":condition},reason="Serial numbers generated in bulk"))
    db.commit(); return {"created":len(serials),"first":serials[0],"last":serials[-1]}

@router.post("/inventory/import", status_code=201)
async def import_inventory(file: UploadFile = File(...), db=Depends(get_db), u=Depends(current_user)):
    require_inventory_admin(db,u)
    if not (file.filename or "").lower().endswith((".xlsx", ".xlsm")): raise HTTPException(415,"Upload an .xlsx workbook")
    data=await file.read()
    if len(data)>8*1024*1024: raise HTTPException(413,"Workbook must be 8 MB or smaller")
    try:
        from openpyxl import load_workbook
        wb=load_workbook(__import__("io").BytesIO(data),read_only=True,data_only=True)
        ws=wb["Inventory"] if "Inventory" in wb.sheetnames else wb.active
        headers=[str(c.value or "").strip().lower().replace(" ","_") for c in next(ws.iter_rows(min_row=1,max_row=1))]
        required={"item_code","item_name","category","unit","tracking_mode","quantity"}
        if not required.issubset(set(headers)): raise ValueError("Missing required columns: "+", ".join(sorted(required-set(headers))))
        idx={h:i for i,h in enumerate(headers)}; created=[]; updated=[]; errors=[]; seen=set()
        for rn, cells in enumerate(ws.iter_rows(min_row=2,values_only=True),start=2):
            if not any(v is not None and str(v).strip() for v in cells): continue
            try:
                get=lambda k: cells[idx[k]] if idx[k]<len(cells) else None
                code=str(get("item_code") or "").strip(); name=str(get("item_name") or "").strip(); category=str(get("category") or "").strip(); unit=str(get("unit") or "piece").strip(); mode=str(get("tracking_mode") or "QUANTITY").strip().upper(); qty=int(get("quantity"))
                if not code or not name or not category: raise ValueError("item_code, item_name and category are required")
                if mode not in ("QUANTITY","SERIALIZED"): raise ValueError("tracking_mode must be QUANTITY or SERIALIZED")
                if qty<0: raise ValueError("quantity cannot be negative")
                if code in seen: raise ValueError("duplicate item_code in workbook")
                seen.add(code); x=db.query(InventoryItem).filter_by(code=code).first()
                if x:
                    signed=db.query(func.coalesce(func.sum(InventoryTransaction.quantity * case((InventoryTransaction.action.in_(("ISSUE","CONSUME","DAMAGE")), -1), else_=1)),0)).filter_by(item_id=x.id).scalar()
                    if qty + int(signed or 0) < 0: raise ValueError("quantity would put available stock below zero because units are already issued or consumed")
                    x.name=name; x.category=category; x.unit=unit; x.tracking_mode=mode; x.total_quantity=qty; x.notes=str(get("notes") or "").strip() or None; updated.append(code)
                else:
                    x=InventoryItem(code=code,name=name,category=category,unit=unit,tracking_mode=mode,total_quantity=qty,notes=str(get("notes") or "").strip() or None,created_by=u.id); db.add(x); created.append(code)
            except Exception as exc: errors.append({"row":rn,"message":str(exc)})
        if errors: db.rollback(); return {"created":0,"updated":0,"errors":errors,"message":"No rows imported. Fix the listed rows and upload again."}
        db.add(Audit(actor_id=u.id,action="inventory.import",entity="inventory_item",after={"created":len(created),"updated":len(updated)},reason="Inventory imported from Excel")); db.commit()
        return {"created":len(created),"updated":len(updated),"errors":[]}
    except HTTPException: raise
    except Exception as exc: raise HTTPException(422,f"Could not read workbook: {exc}")

@router.get("/inventory/items/{item_id}/photos")
def item_photos(item_id:str,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u)
    if not db.get(InventoryItem,item_id): raise HTTPException(404,"Inventory item not found")
    return [row(p) for p in db.query(InventoryItemPhoto).filter_by(item_id=item_id).order_by(InventoryItemPhoto.created_at)]

@router.post("/inventory/items/{item_id}/photos",status_code=201)
async def add_item_photo(item_id:str,request:Request,filename:str="batch-photo.jpg",db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u); item=db.get(InventoryItem,item_id)
    if not item: raise HTTPException(404,"Inventory item not found")
    data=await request.body(); kind="image/jpeg" if data[:3]==b"\xff\xd8\xff" else "image/png" if data[:8]==b"\x89PNG\r\n\x1a\n" else "image/webp" if data[:4]==b"RIFF" and data[8:12]==b"WEBP" else None
    if not data or len(data)>3*1024*1024: raise HTTPException(413,"Photo must be between 1 byte and 3 MB")
    if not kind: raise HTTPException(415,"Only JPEG, PNG and WebP photos are accepted")
    if db.query(InventoryItemPhoto).filter_by(item_id=item_id).count()>=20: raise HTTPException(409,"Photo limit reached for this inventory item")
    p=InventoryItemPhoto(item_id=item_id,uploader_id=u.id,filename=filename[:180],content_type=kind,size=len(data),data=data); db.add(p); db.commit(); return row(p)

@router.get("/inventory/item-photos/{photo_id}")
def get_item_photo(photo_id:str,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u); p=db.get(InventoryItemPhoto,photo_id)
    if not p: raise HTTPException(404,"Photo not found")
    return Response(p.data,media_type=p.content_type,headers={"Content-Disposition":f'inline; filename="{p.filename}"',"Cache-Control":"private, max-age=3600"})

@router.delete("/inventory/item-photos/{photo_id}")
def delete_item_photo(photo_id:str,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u); p=db.get(InventoryItemPhoto,photo_id)
    if not p: raise HTTPException(404,"Photo not found")
    db.delete(p); db.commit(); return {"deleted":True}

class ItemPatch(BaseModel):
    code:str|None=Field(default=None,min_length=2,max_length=60); name:str|None=Field(default=None,min_length=2,max_length=200)
    category:str|None=Field(default=None,min_length=2,max_length=80); unit:str|None=None; total_quantity:int|None=Field(default=None,ge=0)
    tracking_mode:Literal["QUANTITY","SERIALIZED"]|None=None; notes:str|None=None

@router.patch("/inventory/items/{item_id}")
def update_item(item_id:str,b:ItemPatch,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u); x=db.get(InventoryItem,item_id)
    if not x or not x.active: raise HTTPException(404,"Inventory item not found")
    changes=b.model_dump(exclude_unset=True)
    if "total_quantity" in changes and changes["total_quantity"] is not None:
        signed=db.query(func.coalesce(func.sum(InventoryTransaction.quantity * case((InventoryTransaction.action.in_(("ISSUE","CONSUME","DAMAGE")), -1), else_=1)),0)).filter_by(item_id=x.id).scalar()
        if changes["total_quantity"] + int(signed or 0) < 0: raise HTTPException(409,"New total cannot be lower than stock already issued or consumed")
    for k,v in changes.items(): setattr(x,k,v)
    db.add(Audit(actor_id=u.id,action="inventory.item.update",entity="inventory_item",entity_id=x.id,after=changes,reason="Catalogue item updated"))
    try: db.commit()
    except Exception: db.rollback(); raise HTTPException(409,"Item code already exists or values conflict")
    return row(x)

@router.delete("/inventory/items/{item_id}")
def delete_item(item_id: str, db=Depends(get_db), u=Depends(current_user)):
    """Permanently delete a catalogue item and its inventory-owned child rows.

    Keep a standalone audit record, but remove transactions, serialized assets,
    and photos so the item is actually removed from the database. Refuse while
    stock is still checked out to an event.
    """
    require_inventory_admin(db, u)
    item = db.get(InventoryItem, item_id)
    if not item:
        raise HTTPException(404, "Inventory item not found")

    issued = db.query(func.coalesce(func.sum(InventoryTransaction.quantity), 0)).filter_by(item_id=item.id, action="ISSUE").scalar() or 0
    returned = db.query(func.coalesce(func.sum(InventoryTransaction.quantity), 0)).filter_by(item_id=item.id, action="RETURN").scalar() or 0
    if int(issued) - int(returned) > 0:
        raise HTTPException(409, "Cannot permanently delete this item while units are still checked out to events. Record the returns first.")

    asset_ids = [a.id for a in db.query(InventoryAsset.id).filter_by(item_id=item.id).all()]
    asset_photo_count = 0
    if asset_ids:
        asset_photo_count = db.query(func.count(InventoryAssetPhoto.id)).filter(InventoryAssetPhoto.asset_id.in_(asset_ids)).scalar() or 0
        db.query(InventoryAssetPhoto).filter(InventoryAssetPhoto.asset_id.in_(asset_ids)).delete(synchronize_session=False)
    item_photo_count = db.query(func.count(InventoryItemPhoto.id)).filter_by(item_id=item.id).scalar() or 0
    transaction_count = db.query(func.count(InventoryTransaction.id)).filter_by(item_id=item.id).scalar() or 0
    asset_count = len(asset_ids)

    db.query(InventoryAsset).filter_by(item_id=item.id).delete(synchronize_session=False)
    db.query(InventoryItemPhoto).filter_by(item_id=item.id).delete(synchronize_session=False)
    db.query(InventoryTransaction).filter_by(item_id=item.id).delete(synchronize_session=False)
    db.add(Audit(
        actor_id=u.id,
        action="inventory.item.delete",
        entity="inventory_item",
        entity_id=item.id,
        before={"code": item.code, "name": item.name, "category": item.category,
                "tracking_mode": item.tracking_mode, "total_quantity": item.total_quantity,
                "assets_deleted": asset_count, "asset_photos_deleted": int(asset_photo_count),
                "item_photos_deleted": int(item_photo_count), "transactions_deleted": int(transaction_count)},
        reason="Inventory item and all item-owned records permanently deleted",
    ))
    db.delete(item)
    db.commit()
    return {"deleted": True, "assets_deleted": asset_count, "photos_deleted": int(asset_photo_count) + int(item_photo_count), "transactions_deleted": int(transaction_count)}

class AssetIn(BaseModel):
    item_id:str; serial_number:str=Field(min_length=1,max_length=120); condition:Literal["GOOD","DAMAGED","MISSING","UNDER_REPAIR"]="GOOD"; notes:str|None=None

@router.get("/inventory/assets")
def assets(item_id:str|None=None,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u)
    q=db.query(InventoryAsset).order_by(InventoryAsset.serial_number)
    if item_id: q=q.filter_by(item_id=item_id)
    return [{**row(a), "photo_count": db.query(func.count(InventoryAssetPhoto.id)).filter_by(asset_id=a.id).scalar()} for a in q.limit(1000).all()]

@router.post("/inventory/assets",status_code=201)
def create_asset(b:AssetIn,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u); item=db.get(InventoryItem,b.item_id)
    if not item or not item.active: raise HTTPException(404,"Inventory item not found")
    if item.tracking_mode!="SERIALIZED": raise HTTPException(422,"Switch this catalogue item to Serialized tracking first")
    a=InventoryAsset(**b.model_dump()); db.add(a)
    try: db.commit()
    except Exception: db.rollback(); raise HTTPException(409,"That serial number already exists for this item")
    return row(a)

class AssetPatch(BaseModel):
    serial_number: str = Field(min_length=1, max_length=120)
    condition: Literal["GOOD","DAMAGED","MISSING","UNDER_REPAIR"] = "GOOD"
    notes: str | None = None

@router.patch("/inventory/assets/{asset_id}")
def update_asset(asset_id: str, b: AssetPatch, db=Depends(get_db), u=Depends(current_user)):
    require_inventory_admin(db,u)
    asset = db.get(InventoryAsset, asset_id)
    if not asset:
        raise HTTPException(404, "Serialized asset not found")
    asset.serial_number = b.serial_number.strip()
    asset.condition = b.condition
    asset.notes = b.notes
    db.add(Audit(actor_id=u.id, action="inventory.asset.update", entity="inventory_asset",
                 entity_id=asset.id, after=b.model_dump(), reason="Serialized asset updated"))
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(409, "That serial number already exists for this inventory item")
    return row(asset)

@router.delete("/inventory/assets/{asset_id}")
def delete_asset(asset_id: str, db=Depends(get_db), u=Depends(current_user)):
    require_inventory_admin(db,u)
    asset = db.get(InventoryAsset, asset_id)
    if not asset:
        raise HTTPException(404, "Serialized asset not found")
    db.query(InventoryAssetPhoto).filter_by(asset_id=asset_id).delete(synchronize_session=False)
    db.add(Audit(actor_id=u.id, action="inventory.asset.delete", entity="inventory_asset",
                 entity_id=asset.id, before={"serial_number": asset.serial_number, "item_id": asset.item_id},
                 reason="Serialized asset and its photos deleted"))
    db.delete(asset)
    db.commit()
    return {"deleted": True}

@router.get("/inventory/assets/{asset_id}/photos")
def asset_photos(asset_id:str,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u)
    if not db.get(InventoryAsset,asset_id): raise HTTPException(404,"Asset not found")
    return [row(p) for p in db.query(InventoryAssetPhoto).filter_by(asset_id=asset_id).order_by(InventoryAssetPhoto.created_at)]

@router.post("/inventory/assets/{asset_id}/photos",status_code=201)
async def add_asset_photo(asset_id:str,request:Request,filename:str="photo.jpg",db=Depends(get_db),u=Depends(current_user)):
    asset=db.get(InventoryAsset,asset_id)
    if not asset: raise HTTPException(404,"Asset not found")
    if not has_full_inventory_access(db,u): raise HTTPException(403,"Full inventory access required")
    data=await request.body()
    if not data or len(data)>3*1024*1024: raise HTTPException(413,"Photo must be between 1 byte and 3 MB")
    kind="image/jpeg" if data[:3]==b"\xff\xd8\xff" else "image/png" if data[:8]==b"\x89PNG\r\n\x1a\n" else "image/webp" if data[:4]==b"RIFF" and data[8:12]==b"WEBP" else None
    if not kind: raise HTTPException(415,"Only JPEG, PNG and WebP photos are accepted")
    if db.query(InventoryAssetPhoto).filter_by(asset_id=asset_id).count()>=20: raise HTTPException(409,"Photo limit reached for this serial number")
    photo=InventoryAssetPhoto(asset_id=asset_id,uploader_id=u.id,filename=filename[:180],content_type=kind,size=len(data),data=data); db.add(photo); db.commit(); return row(photo)

@router.delete("/inventory/asset-photos/{photo_id}")
def delete_asset_photo(photo_id: str, db=Depends(get_db), u=Depends(current_user)):
    require_inventory_admin(db,u)
    photo = db.get(InventoryAssetPhoto, photo_id)
    if not photo:
        raise HTTPException(404, "Photo not found")
    asset_id = photo.asset_id
    db.add(Audit(actor_id=u.id, action="inventory.asset_photo.delete", entity="inventory_asset_photo",
                 entity_id=photo.id, before={"asset_id": asset_id, "filename": photo.filename},
                 reason="Incorrect condition photo deleted"))
    db.delete(photo)
    db.commit()
    return {"deleted": True}

@router.get("/inventory/asset-photos/{photo_id}")
def get_asset_photo(photo_id:str,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u)
    photo=db.get(InventoryAssetPhoto,photo_id)
    if not photo: raise HTTPException(404,"Photo not found")
    return Response(photo.data,media_type=photo.content_type,headers={"Content-Disposition":f'inline; filename="{photo.filename}"',"Cache-Control":"private, max-age=3600"})


@router.get("/inventory/export/catalogue")
def export_catalogue(format:Literal["csv","xlsx"]="csv",db=Depends(get_db),u=Depends(current_user)):
    if not has_full_inventory_access(db,u) and not db.query(EventPermissionGrant).filter_by(user_id=u.id).first():
        raise HTTPException(403,"Inventory access not granted")
    head=["Item code","Item","Category","Unit","Tracking mode","Total quantity","Available quantity","Active"]
    rows=[]
    for x in db.query(InventoryItem).order_by(InventoryItem.category,InventoryItem.name).all():
        signed=db.query(func.coalesce(func.sum(InventoryTransaction.quantity * case((InventoryTransaction.action.in_(("ISSUE","CONSUME","DAMAGE")), -1), else_=1)),0)).filter_by(item_id=x.id).scalar()
        rows.append([x.code,x.name,x.category,x.unit,x.tracking_mode,x.total_quantity,max(0,x.total_quantity+int(signed or 0)),x.active])
    db.add(Audit(actor_id=u.id,action="inventory.export.catalogue",entity="inventory_item",reason=f"Downloaded catalogue as {format}")); db.commit()
    return ex.build("inventory-catalogue",format,head,rows)

@router.get("/inventory/export/assets")
def export_assets(format:Literal["csv","xlsx"]="csv",db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u)
    head=["Item code","Item","Category","Serial number","Condition","Notes","Photo count","Created at"]
    rows=[]
    q=db.query(InventoryAsset,InventoryItem).join(InventoryItem,InventoryItem.id==InventoryAsset.item_id).order_by(InventoryItem.name,InventoryAsset.serial_number)
    for a,i in q.all():
        count=db.query(func.count(InventoryAssetPhoto.id)).filter_by(asset_id=a.id).scalar()
        rows.append([i.code,i.name,i.category,a.serial_number,a.condition,a.notes or "",count,a.created_at.isoformat() if a.created_at else ""])
    db.add(Audit(actor_id=u.id,action="inventory.export.assets",entity="inventory_asset",reason=f"Downloaded serialized assets as {format}")); db.commit()
    return ex.build("inventory-assets",format,head,rows)

@router.get("/inventory/export/movements")
def export_movements(format:Literal["csv","xlsx"]="csv",event_id:str|None=None,db=Depends(get_db),u=Depends(current_user)):
    if not has_full_inventory_access(db,u) and not db.query(EventPermissionGrant).filter_by(user_id=u.id).first():
        raise HTTPException(403,"Inventory access not granted")
    head=["Timestamp","Item code","Item","Event","Action","Quantity","Unit","Event POC","Condition","Note","Recorded by"]
    rows=[]
    event_names={e.id:e.name for e in db.query(Event).all()}; user_names={x.id:x.name for x in db.query(User).all()}
    q=db.query(InventoryTransaction,InventoryItem).join(InventoryItem,InventoryItem.id==InventoryTransaction.item_id).order_by(InventoryTransaction.happened_at.desc())
    if event_id:
        if not has_full_inventory_access(db,u) and not db.query(EventPermissionGrant).filter_by(user_id=u.id,event_id=event_id).first():
            raise HTTPException(404,"Event not found")
        q=q.filter(InventoryTransaction.event_id==event_id)
    for t,i in q.limit(10000).all():
        if not has_full_inventory_access(db,u) and t.event_id and not db.query(EventPermissionGrant).filter_by(user_id=u.id,event_id=t.event_id).first(): continue
        rows.append([t.happened_at.isoformat() if t.happened_at else "",i.code,i.name,event_names.get(t.event_id,"") if t.event_id else "",t.action,t.quantity,i.unit,user_names.get(t.event_poc_id,"") if t.event_poc_id else "",t.condition or "",t.note or "",user_names.get(t.recorded_by_id,"") if t.recorded_by_id else ""])
    db.add(Audit(actor_id=u.id,action="inventory.export.movements",entity="inventory_transaction",reason=f"Downloaded movements as {format}")); db.commit()
    return ex.build("inventory-movements",format,head,rows)

@router.get("/inventory/access/me")
def my_inventory_access(db=Depends(get_db),u=Depends(current_user)):
    return {"full_access": has_full_inventory_access(db,u), "can_manage_grants": u.role in GLOBAL}

@router.get("/inventory/full-access-grants")
def list_full_inventory_grants(db=Depends(get_db),u=Depends(current_user)):
    require_core(u)
    rows=db.query(InventoryFullAccessGrant,User).join(User,User.id==InventoryFullAccessGrant.user_id).order_by(User.name).all()
    return [{**row(g), "user_name": person.name, "user_email": person.email, "user_role": person.role} for g,person in rows]

class FullInventoryGrantIn(BaseModel):
    user_id: str

@router.post("/inventory/full-access-grants",status_code=201)
def grant_full_inventory_access(b:FullInventoryGrantIn,db=Depends(get_db),u=Depends(current_user)):
    require_core(u)
    person=db.get(User,b.user_id)
    if not person or not person.active: raise HTTPException(404,"Active user not found")
    if person.role in GLOBAL: raise HTTPException(409,"This person already has full inventory access through their Core role")
    g=InventoryFullAccessGrant(user_id=person.id,granted_by_id=u.id)
    db.add(g); db.add(Audit(actor_id=u.id,action="inventory.full_access.grant",entity="inventory_full_access_grant",entity_id=g.id,after={"user_id":person.id},reason="Full inventory access granted"))
    try: db.commit()
    except Exception: db.rollback(); raise HTTPException(409,"Full inventory access is already granted to this user")
    return {**row(g),"user_name":person.name,"user_email":person.email,"user_role":person.role}

@router.delete("/inventory/full-access-grants/{grant_id}")
def revoke_full_inventory_access(grant_id:str,db=Depends(get_db),u=Depends(current_user)):
    require_core(u)
    g=db.get(InventoryFullAccessGrant,grant_id)
    if not g: raise HTTPException(404,"Inventory access grant not found")
    db.add(Audit(actor_id=u.id,action="inventory.full_access.revoke",entity="inventory_full_access_grant",entity_id=g.id,before={"user_id":g.user_id},reason="Full inventory access revoked"))
    db.delete(g); db.commit()
    return {"revoked":True}

@router.post("/inventory/grants",status_code=201)
def grant(b:GrantIn,db=Depends(get_db),u=Depends(current_user)):
    require_inventory_admin(db,u)
    if not db.get(User,b.user_id) or not db.get(Event,b.event_id): raise HTTPException(404,"User or event not found")
    g=EventPermissionGrant(**b.model_dump(),granted_by_id=u.id); db.add(g)
    try: db.commit()
    except Exception: db.rollback(); raise HTTPException(409,"Grant already exists")
    return row(g)

@router.get("/inventory/grants")
def list_inventory_event_grants(db=Depends(get_db),u=Depends(current_user)):
    require_core(u)
    rows=db.query(EventPermissionGrant,User,Event).join(User,User.id==EventPermissionGrant.user_id).join(Event,Event.id==EventPermissionGrant.event_id).order_by(User.name,Event.name,EventPermissionGrant.permission).all()
    return [{**row(g),"user_name":person.name,"user_email":person.email,"user_role":person.role,"event_name":event.name,"permission_label":"View inventory" if g.permission=="inventory.view" else "Issue / return / record movement"} for g,person,event in rows]

class MultiGrantIn(BaseModel):
    user_id:str
    event_ids:list[str]=Field(min_length=1,max_length=200)
    permission:Literal["inventory.view","inventory.issue"]

@router.post("/inventory/grants/bulk",status_code=201)
def grant_inventory_events_bulk(b:MultiGrantIn,db=Depends(get_db),u=Depends(current_user)):
    require_core(u)
    person=db.get(User,b.user_id)
    if not person or not person.active: raise HTTPException(404,"Active user not found")
    ids=list(dict.fromkeys(b.event_ids))
    if len(ids)!=len(b.event_ids): raise HTTPException(422,"Duplicate events selected")
    events=db.query(Event).filter(Event.id.in_(ids)).all()
    if len(events)!=len(ids): raise HTTPException(404,"One or more selected events were not found")
    existing={(x.event_id,x.permission) for x in db.query(EventPermissionGrant).filter_by(user_id=person.id).all()}
    added=[]
    for eid in ids:
        if (eid,b.permission) not in existing:
            g=EventPermissionGrant(user_id=person.id,event_id=eid,permission=b.permission,granted_by_id=u.id); db.add(g); added.append(g)
    db.add(Audit(actor_id=u.id,action="inventory.event_access.bulk_grant",entity="event_permission_grant",after={"user_id":person.id,"event_ids":ids,"permission":b.permission},reason="Bulk event inventory access granted"))
    db.commit()
    return {"created":len(added),"already_granted":len(ids)-len(added)}

@router.delete("/inventory/grants/{grant_id}")
def revoke_inventory_event_grant(grant_id:str,db=Depends(get_db),u=Depends(current_user)):
    require_core(u)
    g=db.get(EventPermissionGrant,grant_id)
    if not g: raise HTTPException(404,"Inventory event grant not found")
    db.add(Audit(actor_id=u.id,action="inventory.event_access.revoke",entity="event_permission_grant",entity_id=g.id,before={"user_id":g.user_id,"event_id":g.event_id,"permission":g.permission},reason="Inventory event access revoked"))
    db.delete(g); db.commit(); return {"revoked":True}

@router.get("/events/{event_id}/inventory-summary")
def event_inventory_summary(event_id:str,db=Depends(get_db),u=Depends(current_user)):
    check_event(db,u,event_id)
    rows=db.query(InventoryTransaction,InventoryItem).join(InventoryItem,InventoryItem.id==InventoryTransaction.item_id).filter(InventoryTransaction.event_id==event_id).order_by(InventoryItem.name).all()
    summary={}
    for tx,item in rows:
        rec=summary.setdefault(item.id,{"item_id":item.id,"item_name":item.name,"item_code":item.code,"unit":item.unit,"issued":0,"returned":0,"consumed":0,"damaged":0,"currently_allocated":0})
        if tx.action=="ISSUE": rec["issued"]+=tx.quantity
        elif tx.action=="RETURN": rec["returned"]+=tx.quantity
        elif tx.action=="CONSUME": rec["consumed"]+=tx.quantity
        elif tx.action=="DAMAGE": rec["damaged"]+=tx.quantity
    for rec in summary.values(): rec["currently_allocated"]=max(0,rec["issued"]-rec["returned"]-rec["consumed"]-rec["damaged"])
    return list(summary.values())

@router.get("/inventory/events/{event_id}/ledger")
def event_ledger(event_id:str,db=Depends(get_db),u=Depends(current_user)):
    scoped(db,u,event_id)
    q=db.query(InventoryTransaction).filter_by(event_id=event_id).order_by(InventoryTransaction.happened_at.desc())
    return [row(t) for t in q.limit(500).all()]
class TransferIn(BaseModel):
    item_id:str; from_event_id:str; to_event_id:str; quantity:int=Field(gt=0)
    source_poc_id:str|None=None; destination_poc_id:str|None=None; note:str|None=None

@router.post("/inventory/transfers",status_code=201)
def transfer(b:TransferIn,db=Depends(get_db),u=Depends(current_user)):
    if b.from_event_id==b.to_event_id: raise HTTPException(422,"Choose two different events")
    scoped(db,u,b.from_event_id); scoped(db,u,b.to_event_id)
    if not has_full_inventory_access(db,u):
        for eid in (b.from_event_id,b.to_event_id):
            if not db.query(EventPermissionGrant).filter_by(user_id=u.id,event_id=eid,permission="inventory.issue").first():
                raise HTTPException(403,"Transfer requires issue permission for both events")
    item=db.get(InventoryItem,b.item_id)
    if not item or not item.active: raise HTTPException(404,"Inventory item not found")
    issued=db.query(func.coalesce(func.sum(InventoryTransaction.quantity),0)).filter_by(item_id=item.id,event_id=b.from_event_id,action="ISSUE").scalar() or 0
    returned=db.query(func.coalesce(func.sum(InventoryTransaction.quantity),0)).filter_by(item_id=item.id,event_id=b.from_event_id,action="RETURN").scalar() or 0
    if b.quantity>issued-returned: raise HTTPException(409,f"Source event has only {issued-returned} outstanding units")
    transfer_note="Transfer to event: "+b.to_event_id+(" | "+b.note if b.note else "")
    back=InventoryTransaction(item_id=item.id,event_id=b.from_event_id,action="RETURN",quantity=b.quantity,event_poc_id=b.source_poc_id,received_by_id=b.destination_poc_id,note="Transfer out · "+transfer_note,recorded_by_id=u.id)
    onward=InventoryTransaction(item_id=item.id,event_id=b.to_event_id,action="ISSUE",quantity=b.quantity,event_poc_id=b.destination_poc_id,handed_by_id=b.source_poc_id,note="Transfer in from event: "+b.from_event_id+(" | "+b.note if b.note else ""),recorded_by_id=u.id)
    db.add_all([back,onward]); db.add(Audit(actor_id=u.id,action="inventory.transfer",entity="inventory_item",entity_id=item.id,before={"from_event":b.from_event_id,"outstanding":issued-returned},after={"to_event":b.to_event_id,"quantity":b.quantity},reason=b.note or "Event-to-event custody transfer"))
    try: db.commit()
    except Exception: db.rollback(); raise HTTPException(409,"Transfer could not be committed; no movement recorded")
    return {"status":"transferred","quantity":b.quantity,"unit":item.unit,"from_event_id":b.from_event_id,"to_event_id":b.to_event_id,"source_transaction":row(back),"destination_transaction":row(onward)}

@router.post("/inventory/transactions",status_code=201)
def transact(b:TxIn,db=Depends(get_db),u=Depends(current_user)):
    scoped(db,u,b.event_id); item=db.get(InventoryItem,b.item_id)
    if not item or not item.active: raise HTTPException(404,"Inventory item not found")
    if b.action in ("ISSUE","CONSUME","DAMAGE") and not has_full_inventory_access(db,u):
        if not db.query(EventPermissionGrant).filter_by(user_id=u.id,event_id=b.event_id,permission="inventory.issue").first(): raise HTTPException(403,"Issue permission required")
    signed=db.query(func.coalesce(func.sum(InventoryTransaction.quantity * case((InventoryTransaction.action.in_(("ISSUE","CONSUME","DAMAGE")), -1), else_=1)),0)).filter_by(item_id=item.id).scalar()
    available=item.total_quantity+int(signed or 0)
    if b.action in ("ISSUE","CONSUME","DAMAGE") and b.quantity>available: raise HTTPException(409,f"Only {available} {item.unit}(s) currently available")
    if b.action=="RETURN":
        issued=db.query(func.coalesce(func.sum(InventoryTransaction.quantity),0)).filter_by(item_id=item.id,event_id=b.event_id,action="ISSUE").scalar() or 0
        returned=db.query(func.coalesce(func.sum(InventoryTransaction.quantity),0)).filter_by(item_id=item.id,event_id=b.event_id,action="RETURN").scalar() or 0
        if b.quantity>issued-returned: raise HTTPException(409,"Return quantity exceeds outstanding issued quantity")
    t=InventoryTransaction(**b.model_dump(exclude={"happened_at"}),happened_at=b.happened_at or dt.datetime.now(dt.timezone.utc),recorded_by_id=u.id)
    db.add(t); db.add(Audit(actor_id=u.id,action="inventory."+b.action.lower(),entity="inventory_transaction",entity_id=t.id,before={"available":available},after={"quantity":b.quantity,"event_id":b.event_id,"item_id":item.id},reason=b.note or "Inventory custody update"))
    db.commit(); return row(t)
