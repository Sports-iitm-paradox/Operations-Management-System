"""Venue-to-control-room dispatch queue with auditable updates."""
import datetime as dt
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import Boolean, Text
from sqlalchemy.orm import Mapped
from .models import Base, PK, FK, S, D, now, Event, User, Audit, Notification
from .models_ext import EventAssignment, EventPermissionGrant
from .security import current_user, get_db, GLOBAL

router=APIRouter(prefix='/api/v1')
class Dispatch(Base):
 __tablename__='dispatch_requests'
 id:Mapped[str]=PK(); event_id:Mapped[str]=FK('events.id',index=True); venue:Mapped[str]=S(160); title:Mapped[str]=S(250); description:Mapped[str]=S(); category:Mapped[str]=S(60); priority:Mapped[str]=S(20,default='MEDIUM'); status:Mapped[str]=S(30,default='REPORTED',index=True); created_by:Mapped[str]=FK('users.id'); assigned_to:Mapped[str|None]=FK('users.id',nullable=True); acknowledged_by:Mapped[str|None]=FK('users.id',nullable=True); due_at= D(nullable=True); resolution:Mapped[str|None]=S(nullable=True); created_at=D(default=now); updated_at=D(default=now)
class DispatchUpdate(Base):
 __tablename__='dispatch_updates'
 id:Mapped[str]=PK(); request_id:Mapped[str]=FK('dispatch_requests.id',index=True); actor_id:Mapped[str]=FK('users.id'); action:Mapped[str]=S(40); message:Mapped[str]=S(); created_at=D(default=now)
class Create(BaseModel): event_id:str; venue:str=Field(min_length=2,max_length=160); title:str=Field(min_length=3,max_length=250); description:str=Field(min_length=3); category:str='General'; priority:str='MEDIUM'; due_minutes:int=Field(default=30,ge=5,le=480)
class Act(BaseModel): message:str=Field(default='',max_length=2000); assigned_to:str|None=None

def allowed(db,u,eid):
 if u.role in GLOBAL:return
 if db.query(EventAssignment).filter_by(event_id=eid,user_id=u.id).first():return
 if db.query(EventPermissionGrant).filter_by(event_id=eid,user_id=u.id).first():return
 raise HTTPException(404,'Event not found')

def run_sla_sweep(db):
 # Idempotent sweep: a request is escalated once when its SLA expires.
 active=('REPORTED','ACKNOWLEDGED','ASSIGNED','ACCEPTED','IN_PROGRESS','BLOCKED')
 candidates=db.query(Dispatch).filter(Dispatch.status.in_(active),Dispatch.due_at.isnot(None),Dispatch.due_at < now()).all()
 changed=0
 for x in candidates:
  already=db.query(DispatchUpdate).filter_by(request_id=x.id,action='SLA_ESCALATED').first()
  if already: continue
  x.status='ESCALATED';x.priority='CRITICAL';x.updated_at=now()
  db.add(DispatchUpdate(request_id=x.id,actor_id=x.created_by,action='SLA_ESCALATED',message='Automatically escalated: SLA deadline passed.'))
  recipients={x.created_by}
  if x.assigned_to: recipients.add(x.assigned_to)
  for uid in recipients:
   db.add(Notification(user_id=uid,title='Dispatch request escalated',body=f'{x.title} at {x.venue} is overdue and has been escalated to Critical.'))
  changed+=1
 if changed: db.commit()
 return changed

def pack(x):
 d={k:getattr(x,k) for k in ('id','event_id','venue','title','description','category','priority','status','created_by','assigned_to','acknowledged_by','due_at','resolution','created_at','updated_at')}
 d['overdue']=bool(x.due_at and x.due_at < now() and x.status not in ('RESOLVED','VERIFIED'))
 d['age_minutes']=max(0,int((now()-x.created_at).total_seconds()//60)) if x.created_at else 0
 return d
@router.post('/dispatch/requests',status_code=201)
def create(b:Create,db=Depends(get_db),u=Depends(current_user)):
 if not db.get(Event,b.event_id):raise HTTPException(404,'Event not found')
 allowed(db,u,b.event_id); x=Dispatch(event_id=b.event_id,venue=b.venue,title=b.title,description=b.description,category=b.category,priority=b.priority,created_by=u.id,due_at=now()+dt.timedelta(minutes=b.due_minutes));db.add(x);db.flush();db.add(DispatchUpdate(request_id=x.id,actor_id=u.id,action='REPORTED',message='Request created'));db.commit();return pack(x)
@router.get('/dispatch/requests')
def listing(db=Depends(get_db),u=Depends(current_user),status:str|None=None,event_id:str|None=None):
 q=db.query(Dispatch).order_by(Dispatch.created_at.desc()).limit(300)
 if status:q=q.filter(Dispatch.status==status)
 if event_id:allowed(db,u,event_id);q=q.filter(Dispatch.event_id==event_id)
 xs=q.all();return [pack(x) for x in xs if u.role in GLOBAL or x.created_by==u.id or x.assigned_to==u.id or db.query(EventAssignment).filter_by(event_id=x.event_id,user_id=u.id).first() or db.query(EventPermissionGrant).filter_by(event_id=x.event_id,user_id=u.id).first()]
@router.get('/dispatch/requests/{rid}/updates')
def updates(rid:str,db=Depends(get_db),u=Depends(current_user)):
 x=db.get(Dispatch,rid)
 if not x:raise HTTPException(404,'Request not found')
 allowed(db,u,x.event_id);return [{'id':z.id,'action':z.action,'message':z.message,'actor_id':z.actor_id,'created_at':z.created_at} for z in db.query(DispatchUpdate).filter_by(request_id=rid).order_by(DispatchUpdate.created_at).all()]
@router.get('/dispatch/feed')
def feed(db=Depends(get_db),u=Depends(current_user),since:str|None=None):
 q=db.query(DispatchUpdate).order_by(DispatchUpdate.created_at.desc()).limit(100)
 rows=q.all()
 out=[]
 for z in rows:
  x=db.get(Dispatch,z.request_id)
  if not x: continue
  if u.role not in GLOBAL and x.created_by!=u.id and x.assigned_to!=u.id and not db.query(EventAssignment).filter_by(event_id=x.event_id,user_id=u.id).first() and not db.query(EventPermissionGrant).filter_by(event_id=x.event_id,user_id=u.id).first(): continue
  out.append({'id':z.id,'request_id':x.id,'title':x.title,'venue':x.venue,'event_id':x.event_id,'action':z.action,'message':z.message,'actor_id':z.actor_id,'created_at':z.created_at,'priority':x.priority,'status':x.status,'overdue':pack(x)['overdue']})
 return out

@router.post('/dispatch/requests/{rid}/{action}')
def action(rid:str,action:str,b:Act,db=Depends(get_db),u=Depends(current_user)):
 x=db.get(Dispatch,rid)
 if not x:raise HTTPException(404,'Request not found')
 allowed(db,u,x.event_id); allowed_actions={'acknowledge':'ACKNOWLEDGED','assign':'ASSIGNED','accept':'ACCEPTED','start':'IN_PROGRESS','block':'BLOCKED','resolve':'RESOLVED','verify':'VERIFIED','escalate':'ESCALATED'}
 if action not in allowed_actions:raise HTTPException(404,'Unknown action')
 if action=='assign':
  if u.role not in GLOBAL:raise HTTPException(403,'Control-room access required')
  if not b.assigned_to or not db.get(User,b.assigned_to):raise HTTPException(422,'Select a valid assignee')
  x.assigned_to=b.assigned_to
 if action=='acknowledge':x.acknowledged_by=u.id
 if action=='accept' and x.assigned_to!=u.id and u.role not in GLOBAL:raise HTTPException(403,'Only the assigned responder can accept')
 if action in ('resolve','verify') and u.role not in GLOBAL and x.created_by!=u.id:raise HTTPException(403,'Control-room or requester required')
 x.status=allowed_actions[action];x.updated_at=now()
 if action=='verify':x.resolution=x.resolution or b.message or 'Verified'
 if action=='resolve':x.resolution=b.message or 'Resolved'
 db.add(DispatchUpdate(request_id=x.id,actor_id=u.id,action=x.status,message=b.message or action.replace('_',' ').title()));db.add(Audit(actor_id=u.id,action='dispatch.'+action,entity='dispatch_request',entity_id=x.id,after={'status':x.status},reason=b.message or None));db.commit();return pack(x)
