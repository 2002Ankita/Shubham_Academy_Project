from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from typing import List, Optional
from datetime import datetime
from bson import ObjectId
import os
import re as _re
from app.models.material import Material
from app.services.auth_service import get_current_user
from app.routers.auth import oauth2_scheme
from app.core.database import get_gridfs_bucket, get_database
from pydantic import BaseModel

router = APIRouter(prefix="/materials", tags=["Materials"])

class MaterialResponse(BaseModel):
    id: str
    title: str
    standard: str
    subject: str
    fileType: str
    size: str
    sizeBytes: Optional[int] = None
    filename: Optional[str] = None
    contentType: Optional[str] = None
    description: Optional[str] = None
    branch: Optional[str] = None
    storageBackend: str = "gridfs"
    teacherName: Optional[str] = None
    uploadDate: str

ALLOWED_EXTENSIONS = {".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".png", ".jpg", ".jpeg", ".txt"}
MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024  # 20 MB per file

MIME_MAP = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".txt": "text/plain",
}


def _to_response(m: Material) -> MaterialResponse:
    return MaterialResponse(
        id=str(m.id),
        title=m.title,
        standard=m.standard,
        subject=m.subject,
        fileType=m.file_type,
        size=m.size,
        sizeBytes=getattr(m, "size_bytes", None),
        filename=getattr(m, "filename", None),
        contentType=getattr(m, "content_type", None) or "application/pdf",
        description=m.description,
        branch=getattr(m, "branch", None),
        storageBackend=getattr(m, "storage_backend", None) or ("gridfs" if getattr(m, "file_id", None) else "local"),
        teacherName=m.teacher_name,
        uploadDate=m.upload_date.strftime("%Y-%m-%d") if m.upload_date else "",
    )


def _format_size(size_bytes: int) -> str:
    if size_bytes < 1024 * 1024:
        return f"{max(1, round(size_bytes / 1024))} KB"
    return f"{size_bytes / (1024 * 1024):.1f} MB"


async def _validate_and_read_file(file: UploadFile):
    raw_name = os.path.basename(file.filename or "")
    ext = os.path.splitext(raw_name)[1].lower()
    if not raw_name or ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext or 'unknown'}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )
    clean_name = _re.sub(r"[^A-Za-z0-9._-]", "_", raw_name)
    content_type = file.content_type or MIME_MAP.get(ext, "application/octet-stream")

    chunks = []
    size_bytes = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        size_bytes += len(chunk)
        if size_bytes > MAX_FILE_SIZE_BYTES:
            raise HTTPException(status_code=413, detail="File size exceeds maximum allowed limit (20 MB).")
        chunks.append(chunk)
    if size_bytes == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    data = b"".join(chunks)

    # Light safety check for PDF magic header when extension is .pdf
    if ext == ".pdf" and not data[:5].startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="Invalid PDF file header.")

    return clean_name, content_type, data, size_bytes


async def _stream_gridfs_material(mat: Material, disposition: str):
    file_id_str = getattr(mat, "file_id", None)
    filename = getattr(mat, "filename", None) or (os.path.basename(mat.file_path) if mat.file_path else "material.pdf")
    if "_" in filename and len(filename.split("_")[0]) == 32:
        filename = filename[33:]
    ext = os.path.splitext(filename)[1].lower()
    content_type = getattr(mat, "content_type", None) or MIME_MAP.get(ext, "application/octet-stream")

    if file_id_str:
        try:
            bucket = get_gridfs_bucket()
            grid_out = await bucket.open_download_stream(ObjectId(file_id_str))
        except Exception:
            raise HTTPException(status_code=404, detail="Stored file not found in permanent GridFS storage.")

        async def _iter_chunks():
            while True:
                chunk = await grid_out.readchunk()
                if not chunk:
                    break
                yield chunk

        headers = {
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "X-Storage-Backend": "mongodb-gridfs",
        }
        return StreamingResponse(_iter_chunks(), media_type=content_type, headers=headers)

    # Legacy local disk fallback (read-only backward compatibility)
    if mat.file_path and os.path.exists(mat.file_path):
        return FileResponse(
            mat.file_path,
            filename=filename,
            media_type=content_type,
            content_disposition_type=disposition,
        )
    raise HTTPException(status_code=404, detail="File not found on server.")


@router.post("", response_model=MaterialResponse)
async def upload_material(
    title: str = Form(...),
    standard: str = Form(...),
    subject: str = Form(...),
    fileType: str = Form(...),
    description: Optional[str] = Form(None),
    branch: Optional[str] = Form(None),
    file: UploadFile = File(...),
    token: str = Depends(oauth2_scheme),
):
    user = await get_current_user(token)
    role_norm = (getattr(user, "role", "") or "").upper().replace("-", "_")
    if role_norm not in {"ADMIN", "SUPER_ADMIN", "TEACHER"}:
        raise HTTPException(status_code=403, detail="Only Teachers and Admins can upload study materials.")

    clean_name, content_type, data, size_bytes = await _validate_and_read_file(file)

    # Check MongoDB storage availability (Atlas M0 soft safety check ~490 MB)
    try:
        db = get_database()
        stats = await db.command("dbStats")
        curr_mb = float(stats.get("storageSize", 0)) / (1024 * 1024)
        if curr_mb + (size_bytes / (1024 * 1024)) > 495.0:
            raise HTTPException(
                status_code=507,
                detail=f"MongoDB storage nearing 512 MB limit ({curr_mb:.1f} MB used). Upgrade storage or switch to Cloudinary/S3.",
            )
    except HTTPException:
        raise
    except Exception:
        pass

    bucket = get_gridfs_bucket()
    gridfs_oid = await bucket.upload_from_stream(
        clean_name,
        data,
        metadata={
            "content_type": content_type,
            "title": title,
            "standard": standard,
            "subject": subject,
            "uploaded_by": str(user.id),
            "uploaded_by_name": user.full_name,
        },
    )

    from app.services.teacher_service import resolve_teacher
    teacher = await resolve_teacher(str(user.id))

    mat = Material(
        title=title.strip(),
        standard=standard.strip(),
        subject=subject.strip(),
        file_type=fileType.strip(),
        size=_format_size(size_bytes),
        size_bytes=size_bytes,
        filename=clean_name,
        content_type=content_type,
        description=description,
        branch=branch or getattr(user, "branch", None),
        storage_backend="gridfs",
        file_id=str(gridfs_oid),
        file_path=None,
        teacher=teacher if teacher else None,
        teacher_name=user.full_name,
        upload_date=datetime.utcnow(),
    )
    await mat.insert()
    return _to_response(mat)


@router.get("", response_model=List[MaterialResponse])
async def list_materials(token: str = Depends(oauth2_scheme)):
    await get_current_user(token)
    mats = await Material.find_all().sort("-upload_date").to_list()
    return [_to_response(m) for m in mats]


@router.get("/{id}/view")
async def view_material(id: str, token: str = Depends(oauth2_scheme)):
    await get_current_user(token)
    try:
        mat = await Material.get(ObjectId(id))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid material ID.")
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found")
    return await _stream_gridfs_material(mat, disposition="inline")


@router.get("/{id}/download")
async def download_material(id: str, token: str = Depends(oauth2_scheme)):
    await get_current_user(token)
    try:
        mat = await Material.get(ObjectId(id))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid material ID.")
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found")
    return await _stream_gridfs_material(mat, disposition="attachment")


@router.put("/{id}", response_model=MaterialResponse)
async def update_material(
    id: str,
    title: Optional[str] = Form(None),
    standard: Optional[str] = Form(None),
    subject: Optional[str] = Form(None),
    fileType: Optional[str] = Form(None),
    description: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None),
    token: str = Depends(oauth2_scheme),
):
    user = await get_current_user(token)
    role_norm = (getattr(user, "role", "") or "").upper().replace("-", "_")
    if role_norm not in {"ADMIN", "SUPER_ADMIN", "TEACHER"}:
        raise HTTPException(status_code=403, detail="Only Teachers and Admins can update study materials.")
    try:
        mat = await Material.get(ObjectId(id))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid material ID.")
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found")

    if title is not None and title.strip():
        mat.title = title.strip()
    if standard is not None and standard.strip():
        mat.standard = standard.strip()
    if subject is not None and subject.strip():
        mat.subject = subject.strip()
    if fileType is not None and fileType.strip():
        mat.file_type = fileType.strip()
    if description is not None:
        mat.description = description

    if file is not None and file.filename:
        clean_name, content_type, data, size_bytes = await _validate_and_read_file(file)
        bucket = get_gridfs_bucket()
        new_oid = await bucket.upload_from_stream(
            clean_name,
            data,
            metadata={"content_type": content_type, "title": mat.title, "updated_by": str(user.id)},
        )
        old_file_id = getattr(mat, "file_id", None)
        mat.file_id = str(new_oid)
        mat.filename = clean_name
        mat.content_type = content_type
        mat.size_bytes = size_bytes
        mat.size = _format_size(size_bytes)
        mat.storage_backend = "gridfs"
        mat.file_path = None
        if old_file_id:
            try:
                await bucket.delete(ObjectId(old_file_id))
            except Exception:
                pass

    await mat.save()
    return _to_response(mat)


@router.delete("/{id}")
async def delete_material(id: str, token: str = Depends(oauth2_scheme)):
    user = await get_current_user(token)
    role_norm = (getattr(user, "role", "") or "").upper().replace("-", "_")
    if role_norm not in {"ADMIN", "SUPER_ADMIN", "TEACHER"}:
        raise HTTPException(status_code=403, detail="Only Teachers and Admins can delete study materials.")
    try:
        mat = await Material.get(ObjectId(id))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid material ID.")
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found")

    if getattr(mat, "file_id", None):
        try:
            bucket = get_gridfs_bucket()
            await bucket.delete(ObjectId(mat.file_id))
        except Exception:
            pass
    if mat.file_path and os.path.exists(mat.file_path):
        try:
            os.remove(mat.file_path)
        except Exception:
            pass

    await mat.delete()
    return {"message": "Study material deleted permanently.", "id": id}
