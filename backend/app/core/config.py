import sys
from pathlib import Path
from pydantic import ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
ENV_FILE_PATH = BACKEND_DIR / ".env"

class Settings(BaseSettings):
    PROJECT_NAME: str = "Shubham Academy Management System"
    API_V1_STR: str = "/api"
    
    # Security
    SECRET_KEY: str = "shubham_academy_super_secret_key_dev_2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 43200 # 30 days
    
    # Database
    MONGODB_URL: str = "mongodb://localhost:27017"
    DATABASE_NAME: str = "academy_management"

    # CORS & Deployment (comma-separated URLs in ALLOWED_ORIGINS)
    ALLOWED_ORIGINS: str = ""
    ALLOWED_ORIGIN_REGEX: str = (
        r"^https?://(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.\d+\.\d+)(:\d+)?$"
        r"|^https://[a-zA-Z0-9-]+\.vercel\.app$"
    )
    UPLOAD_DIR: str = "uploads/materials"

    # Fast2SMS WhatsApp & Bulk SMS Integration
    FAST2SMS_API_KEY: str = ""
    FAST2SMS_WHATSAPP_URL: str = "https://www.fast2sms.com/dev/whatsapp"
    FAST2SMS_BULK_URL: str = "https://www.fast2sms.com/dev/bulkV2"
    FAST2SMS_SENDER_PHONE: str = "+918888200091"
    FAST2SMS_PHONE_NUMBER_ID: str = ""
    FAST2SMS_TEMPLATE_TEST_SCHEDULE_ID: str = "55802"
    FAST2SMS_TEMPLATE_FEE_REMINDER_ID: str = "55791"
    FAST2SMS_TEMPLATE_ABSENCE_ID: str = "55812"
    FAST2SMS_TEMPLATE_ADMISSION_CONSENT_ID: str = "55836"
    FAST2SMS_TEMPLATE_TEST_MARKS_ID: str = "56396"
    FAST2SMS_TEMPLATE_TEST_MARKS_MP_ID: str = ""       # Optional MP-specific approved template (avoids hardcoded TP footer)
    FAST2SMS_TEMPLATE_TEST_MARKS_GENERIC_ID: str = ""  # Optional branch-neutral v2 template ({{8}} = Branch)
    FAST2SMS_TEMPLATE_EARLY_LEAVE_ID: str = "56394"
    FAST2SMS_TEMPLATE_FULL_FEE_ID: str = "56393"
    
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE_PATH), 
        env_file_encoding="utf-8", 
        extra="ignore"
    )

try:
    settings = Settings()
except ValidationError as e:
    # Fallback to local development defaults rather than crashing startup
    print(
        "[WARNING] backend/.env missing or incomplete. Falling back to local development defaults. "
        "Create backend/.env from backend/.env.example to customize.",
        file=sys.stderr
    )
    settings = Settings(
        SECRET_KEY="shubham_academy_super_secret_key_dev_2026",
        MONGODB_URL="mongodb://localhost:27017",
        DATABASE_NAME="academy_management"
    )
