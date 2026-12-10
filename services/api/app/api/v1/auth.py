from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import (
    ROLES,
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.db.models import Membership, Organisation, User
from app.db.session import get_db
from app.schemas.auth import (
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserOut,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    role = payload.role if payload.role in ROLES else "site_engineer"
    org = db.query(Organisation).filter(Organisation.name == payload.organisation_name).first()
    if not org:
        org = Organisation(name=payload.organisation_name)
        db.add(org)
        db.flush()

    user = User(
        organisation_id=org.id,
        name=payload.name,
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()

    db.add(Membership(user_id=user.id, organisation_id=org.id, role=role))
    record_audit_log(db, org.id, user.id, "user.register", "user", user.id)
    db.commit()

    return TokenResponse(
        access_token=create_access_token(user.id, org.id, role),
        refresh_token=create_refresh_token(user.id, org.id, role),
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower(), User.is_active.is_(True)).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    membership = (
        db.query(Membership)
        .filter(Membership.user_id == user.id, Membership.organisation_id == user.organisation_id)
        .first()
    )
    role = membership.role if membership else "viewer"
    record_audit_log(db, user.organisation_id, user.id, "user.login", "user", user.id)
    db.commit()

    return TokenResponse(
        access_token=create_access_token(user.id, user.organisation_id, role),
        refresh_token=create_refresh_token(user.id, user.organisation_id, role),
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)):
    decoded = decode_token(payload.refresh_token, expected_type="refresh")
    user_id = decoded.get("sub")
    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    membership = (
        db.query(Membership)
        .filter(Membership.user_id == user.id, Membership.organisation_id == user.organisation_id)
        .first()
    )
    role = membership.role if membership else "viewer"
    return TokenResponse(
        access_token=create_access_token(user.id, user.organisation_id, role),
        refresh_token=create_refresh_token(user.id, user.organisation_id, role),
    )


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    record_audit_log(db, current_user.organisation_id, current_user.id, "user.logout", "user", current_user.id)
    db.commit()
    return {"status": "logged_out"}


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return UserOut(
        id=current_user.id,
        organisation_id=current_user.organisation_id,
        name=current_user.name,
        email=current_user.email,
        role=getattr(current_user, "_active_role", "viewer"),
        is_active=current_user.is_active,
        created_at=current_user.created_at,
    )
