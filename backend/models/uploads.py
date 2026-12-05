from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from pydantic import BaseModel, Field


class Upload(BaseModel):
    id: Optional[int] = None
    filename: str
    path: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


# Note: This is a lightweight Pydantic model used as a placeholder.
# For production, replace with SQLModel/SQLAlchemy models and proper migrations.
