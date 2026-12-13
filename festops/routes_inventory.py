"""Inventory catalogue and immutable custody transactions."""
import datetime as dt
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, case
from .models import Audit, Event, User
from .models_ext import InventoryItem, InventoryTransaction, EventPermissionGrant
from .security import current_user, get_db, GLOBAL
from .services import row

router = APIRouter(prefix="/api/v1")

def require_core(u):
    if u.role not in GLOBAL: raise HTTPException(403,"Core or Deputy Core access required")
def scoped(db,u,event_id):
    if u.role in GLOBAL: return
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
    require_core(u); x=InventoryItem(**b.model_dump(),created_by=u.id); db.add(x)
    try: db.commit()
    except Exception: db.rollback(); raise HTTPException(409,"Inventory code already exists or values conflict")
    return row(x)
@router.get("/inventory/items")
def items(db=Depends(get_db),u=Depends(current_user)):
    if u.role not in GLOBAL and not db.query(EventPermissionGrant).filter_by(user_id=u.id).first(): raise HTTPException(403,"Inventory access not granted")
    active_items=db.query(InventoryItem).filter_by(active=True).order_by(InventoryItem.category,InventoryItem.name).all()
    # Aggregate all ledger balances in one grouped query instead of issuing one SUM
    # query per catalogue item (N+1 round trips, especially costly on hosted Postgres).
    balances=db.query(
        InventoryTransaction.item_id,
        func.coalesce(func.sum(InventoryTransaction.quantity * case(
            (InventoryTransaction.action.in_(("ISSUE","CONSUME","DAMAGE")), -1),
            else_=1)),0).label("signed")
    ).group_by(InventoryTransaction.item_id).all()
    signed_by_item={item_id:int(signed or 0) for item_id,signed in balances}
    return [{**row(x),"available_quantity":max(0,x.total_quantity+signed_by_item.get(x.id,0))}
            for x in active_items]
@router.post("/inventory/grants",status_code=201)
def grant(b:GrantIn,db=Depends(get_db),u=Depends(current_user)):
    require_core(u)
    if not db.get(User,b.user_id) or not db.get(Event,b.event_id): raise HTTPException(404,"User or event not found")
    g=EventPermissionGrant(**b.model_dump(),granted_by_id=u.id); db.add(g)
    try: db.commit()
    except Exception: db.rollback(); raise HTTPException(409,"Grant already exists")
    return row(g)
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
    if u.role not in GLOBAL:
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
    if b.action in ("ISSUE","CONSUME","DAMAGE") and u.role not in GLOBAL:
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
