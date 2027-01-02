"""Orbyte bot client. Import from `orbyte`, not from here."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import inspect
from enum import IntFlag
import json
import mimetypes
import os
import shlex
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple, Type, Union, get_type_hints

__all__ = [
    "OrbyteClient", "Client", "Bot", "Intents", "Permissions", "Server", "Guild", "Channel",
    "TextChannel", "VoiceChannel", "StageChannel", "ForumChannel", "CalendarChannel", "DMChannel",
    "Member", "User", "Message", "Role", "Context", "ButtonContext", "Button", "colors", "Reaction",
    "File", "Attachment", "Poll", "PollOption", "ThreadSummary",
    "OrbyteException", "HTTPException", "Unauthorized", "Forbidden", "NotFound", "Conflict", "PayloadTooLarge",
    "RateLimited", "CommandError", "BadArgument", "MissingRequiredArgument",
    "CheckFailure", "CommandOnCooldown", "check", "server_only", "dm_only", "has_role", "cooldown",
]

__version__ = "2.1.0"
DEFAULT_API_BASE = "https://api.orbyte.fun"
BETA_API_BASE = "https://beta.api.orbyte.fun"
MISSING = object()


class OrbyteException(Exception):
    """Base SDK exception."""


class HTTPException(OrbyteException):
    def __init__(self, status: int, message: str, *, code: str = "", response: Optional[Mapping[str, Any]] = None):
        super().__init__(message)
        self.status = int(status)
        self.code = str(code or "")
        self.response = dict(response or {})


class Unauthorized(HTTPException):
    pass


class Forbidden(HTTPException):
    pass


class NotFound(HTTPException):
    pass


class Conflict(HTTPException):
    pass


class PayloadTooLarge(HTTPException):
    pass


class RateLimited(HTTPException):
    def __init__(self, status: int, message: str, *, retry_after: float = 1.0, code: str = "", response: Optional[Mapping[str, Any]] = None):
        super().__init__(status, message, code=code, response=response)
        self.retry_after = max(0.0, float(retry_after or 1.0))


class CommandError(OrbyteException):
    pass


class MissingRequiredArgument(CommandError):
    def __init__(self, parameter: str):
        super().__init__(f"Missing required argument: {parameter}")
        self.parameter = parameter


class CheckFailure(CommandError):
    """A check said no, so the command did not run."""


class CommandOnCooldown(CheckFailure):
    def __init__(self, retry_after: float):
        self.retry_after = retry_after
        super().__init__(f"Slow down. Try again in {retry_after:.0f} s.")


class BadArgument(CommandError):
    def __init__(self, parameter: str, value: str, expected: str):
        super().__init__(f"Could not convert {parameter!r}={value!r} to {expected}")
        self.parameter = parameter
        self.value = value
        self.expected = expected


class Permissions(IntFlag):
    """Orbyte server permission bits, usable when creating or editing roles."""

    VIEW_CHANNEL = 1
    SEND_MESSAGES = 2
    MANAGE_CHANNELS = 4
    MANAGE_ROLES = 8
    MANAGE_SERVER = 16
    CREATE_INVITE = 32
    KICK_MEMBERS = 64
    ADMINISTRATOR = 128
    MENTION_EVERYONE = 256
    CREATE_CALENDAR_EVENTS = 512
    MANAGE_WEBHOOKS = 1024
    ALL = 2047


@dataclass
@dataclass
class Intents:
    commands: bool = True
    messages: bool = True
    reactions: bool = True
    members: bool = True
    channels: bool = True
    dm_commands: bool = True

    @classmethod
    def default(cls) -> "Intents":
        return cls()

    @classmethod
    def all(cls) -> "Intents":
        return cls(True, True, True, True, True, True)

    @classmethod
    def none(cls) -> "Intents":
        return cls(False, False, False, False, False, False)


@dataclass
class File:
    """A file to upload with a bot message."""

    filename: str
    data: bytes
    content_type: str = "application/octet-stream"

    def __post_init__(self) -> None:
        self.filename = Path(str(self.filename or "attachment")).name or "attachment"
        self.data = bytes(self.data)
        self.content_type = str(self.content_type or "application/octet-stream").split(";", 1)[0].strip().lower()

    @classmethod
    def from_path(
        cls,
        path: Union[str, Path],
        *,
        filename: Optional[str] = None,
        content_type: Optional[str] = None,
    ) -> "File":
        source = Path(path).expanduser()
        data = source.read_bytes()
        guessed = mimetypes.guess_type(source.name)[0] or "application/octet-stream"
        return cls(filename or source.name, data, content_type or guessed)

    @classmethod
    def from_bytes(
        cls,
        data: Union[bytes, bytearray],
        *,
        filename: str = "attachment.bin",
        content_type: str = "application/octet-stream",
    ) -> "File":
        return cls(filename, bytes(data), content_type)


@dataclass
class Attachment:
    id: str = ""
    filename: str = "attachment"
    size: int = 0
    content_type: str = "application/octet-stream"
    url: str = ""
    inline: bool = False
    raw: Dict[str, Any] = field(default_factory=dict, repr=False)

    @classmethod
    def from_data(cls, data: Mapping[str, Any]) -> "Attachment":
        content_type = str(data.get("content_type") or "application/octet-stream")
        return cls(
            id=str(data.get("id") or data.get("attachment_id") or ""),
            filename=str(data.get("file_name") or data.get("filename") or "attachment"),
            size=int(data.get("file_size") or data.get("size") or 0),
            content_type=content_type,
            url=str(data.get("url") or data.get("media_url") or ""),
            inline=content_type.startswith(("image/", "audio/", "video/")),
            raw=dict(data),
        )

    @property
    def is_image(self) -> bool:
        return self.content_type.startswith("image/")

    @property
    def is_audio(self) -> bool:
        return self.content_type.startswith("audio/")

    @property
    def is_video(self) -> bool:
        return self.content_type.startswith("video/")


@dataclass
class PollOption:
    id: str
    label: str
    position: int = 0
    votes: int = 0
    mine: bool = False

    @classmethod
    def from_data(cls, data: Mapping[str, Any]) -> "PollOption":
        return cls(
            id=str(data.get("id") or ""),
            label=str(data.get("label") or ""),
            position=int(data.get("position") or 0),
            votes=int(data.get("votes") or 0),
            mine=bool(data.get("mine")),
        )


@dataclass
class Poll:
    id: str
    question: str
    multiple: bool = False
    options: List[PollOption] = field(default_factory=list)
    message_id: str = ""
    creator_id: str = ""
    created_at: int = 0
    raw: Dict[str, Any] = field(default_factory=dict, repr=False)

    @classmethod
    def from_data(cls, data: Mapping[str, Any]) -> "Poll":
        return cls(
            id=str(data.get("id") or ""),
            question=str(data.get("question") or ""),
            multiple=bool(data.get("multiple")),
            options=[PollOption.from_data(row) for row in data.get("options", []) if isinstance(row, Mapping)],
            message_id=str(data.get("message_id") or ""),
            creator_id=str(data.get("creator_id") or ""),
            created_at=int(data.get("created_at") or 0),
            raw=dict(data),
        )


@dataclass
class ThreadSummary:
    id: str
    name: str = ""
    message_count: int = 0
    updated_at: int = 0

    @classmethod
    def from_message_data(cls, data: Mapping[str, Any]) -> "ThreadSummary":
        return cls(
            id=str(data.get("thread_id") or ""),
            name=str(data.get("thread_name") or ""),
            message_count=int(data.get("thread_count") or data.get("message_count") or 0),
            updated_at=int(data.get("thread_updated_at") or 0),
        )


class _HTTPClient:
    def __init__(self, api_base: str, token: str = "", timeout: float = 20.0):
        self.api_base = str(api_base or DEFAULT_API_BASE).rstrip("/")
        self.token = token
        self.timeout = max(3.0, float(timeout))

    async def request(
        self,
        method: str,
        path: str,
        *,
        json_body: Any = MISSING,
        params: Optional[Mapping[str, Any]] = None,
        form_fields: Optional[Mapping[str, Any]] = None,
        files: Optional[Sequence["File"]] = None,
    ) -> Dict[str, Any]:
        return await asyncio.to_thread(
            self._request_sync, method, path, json_body, params, form_fields, list(files or [])
        )

    def _request_sync(
        self,
        method: str,
        path: str,
        json_body: Any,
        params: Optional[Mapping[str, Any]],
        form_fields: Optional[Mapping[str, Any]],
        files: Sequence["File"],
    ) -> Dict[str, Any]:
        url = self.api_base + (path if str(path).startswith("/") else "/" + str(path))
        if params:
            filtered = {str(k): str(v) for k, v in params.items() if v is not None}
            if filtered:
                url += ("&" if "?" in url else "?") + urllib.parse.urlencode(filtered)

        headers = {
            "Accept": "application/json",
            "User-Agent": f"Orbyte.py/{__version__} (stdlib)",
        }
        if self.token:
            headers["Authorization"] = f"Bot {self.token}"

        data = None
        if files or form_fields is not None:
            if json_body is not MISSING:
                raise ValueError("Use either json_body or multipart form fields/files, not both")
            data, content_type = _encode_multipart(form_fields or {}, files)
            headers["Content-Type"] = content_type
        elif json_body is not MISSING:
            data = json.dumps(json_body, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = "application/json"

        request = urllib.request.Request(url, data=data, headers=headers, method=method.upper())
        response_headers: Mapping[str, Any] = {}
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                raw = response.read()
                status = int(response.status)
                response_headers = response.headers
        except urllib.error.HTTPError as exc:
            raw = exc.read()
            status = int(exc.code)
            response_headers = exc.headers or {}
        except urllib.error.URLError as exc:
            raise HTTPException(0, f"Could not connect to Orbyte: {exc.reason}") from exc
        except TimeoutError as exc:
            raise HTTPException(0, "The Orbyte API request timed out") from exc

        if not raw:
            payload: Dict[str, Any] = {}
        else:
            try:
                decoded = json.loads(raw.decode("utf-8", errors="replace"))
                payload = decoded if isinstance(decoded, dict) else {"data": decoded}
            except json.JSONDecodeError:
                payload = {"error": raw.decode("utf-8", errors="replace") or f"HTTP {status}"}

        if 200 <= status < 300:
            return payload

        message = str(payload.get("error") or payload.get("message") or f"HTTP {status}")
        code = str(payload.get("code") or "")
        if status == 401:
            raise Unauthorized(status, message, code=code, response=payload)
        if status == 403:
            raise Forbidden(status, message, code=code, response=payload)
        if status == 404:
            raise NotFound(status, message, code=code, response=payload)
        if status == 409:
            raise Conflict(status, message, code=code, response=payload)
        if status == 413:
            raise PayloadTooLarge(status, message, code=code, response=payload)
        if status == 429:
            retry_header = response_headers.get("Retry-After") if response_headers else None
            retry_after = payload.get("retry_after") or retry_header or 1
            try:
                retry_after = float(retry_after)
            except (TypeError, ValueError):
                retry_after = 1.0
            raise RateLimited(status, message, retry_after=retry_after, code=code, response=payload)
        raise HTTPException(status, message, code=code, response=payload)


class _Model:
    def __init__(self, client: "OrbyteClient", data: Optional[Mapping[str, Any]] = None):
        self._client = client
        self._update(data or {})

    def _update(self, data: Mapping[str, Any]) -> None:
        self._data = dict(data)

    def __eq__(self, other: Any) -> bool:
        mine, theirs = getattr(self, "id", ""), getattr(other, "id", "")
        return bool(mine) and mine == theirs and (isinstance(other, type(self)) or isinstance(self, type(other)))

    def __hash__(self) -> int:
        return hash(getattr(self, "id", "") or id(self))

    @property
    def raw(self) -> Dict[str, Any]:
        return dict(self._data)


class User(_Model):
    def _update(self, data: Mapping[str, Any]) -> None:
        super()._update(data)
        self.id = str(data.get("id") or data.get("user_id") or "")
        self.username = str(data.get("username") or "")
        self.discriminator = str(data.get("discriminator") or "0000")
        self.display_name = str(data.get("display_name") or data.get("name") or self.username or "Unknown")
        self.display_name_style = data.get("display_name_style") or None
        self.avatar_url = str(data.get("avatar_url") or "")
        self.equipped_decoration = str(data.get("equipped_decoration") or "") or None
        self.about = str(data.get("about") or "")
        self.banner_color_1 = str(data.get("banner_color_1") or "")
        self.banner_color_2 = str(data.get("banner_color_2") or "")
        self.banner_image_url = str(data.get("banner_image_url") or "")
        self.account_role = str(data.get("account_role") or data.get("role") or "user")
        self.badges = _json_list(data.get("badges"))
        self.hidden_badges = _json_list(data.get("hidden_badges"))
        self.username_migrated = bool(data.get("username_migrated"))
        self.previous_username_tag = str(data.get("previous_username_tag") or "")
        self.presence_status = str(data.get("presence_status") or data.get("status") or "offline")
        self.activity_type = str(data.get("activity_type") or "")
        self.activity_name = str(data.get("activity_name") or "")
        self.activity_started_at = _optional_int(data.get("activity_started_at"))
        self.activity_expires_at = _optional_int(data.get("activity_expires_at"))
        self.bot_id = str(data.get("bot_id") or "") or None
        self.bot = bool(
            data.get("is_bot") or data.get("bot") or self.bot_id or
            (self.id and self.id == getattr(self._client.user, "id", None))
        )

    @property
    def name(self) -> str:
        return self.username

    @property
    def mention(self) -> str:
        return f"<@{self.id}>"

    @property
    def tag(self) -> str:
        if self.discriminator and self.discriminator != "0000":
            return f"{self.username}#{self.discriminator}"
        return self.username

    @property
    def legacy_tag(self) -> str:
        return self.previous_username_tag or self.tag

    def __str__(self) -> str:
        return self.tag if self.username else self.display_name

    def __repr__(self) -> str:
        return f"<{self.__class__.__name__} id={self.id!r} name={self.display_name!r} bot={self.bot}>"


class Role(_Model):
    def __init__(self, client: "OrbyteClient", data: Mapping[str, Any], server: Optional["Server"] = None):
        self.server = server
        super().__init__(client, data)

    def _update(self, data: Mapping[str, Any]) -> None:
        super()._update(data)
        self.id = str(data.get("id") or data.get("role_id") or "")
        self.server_id = str(data.get("server_id") or getattr(getattr(self, "server", None), "id", "") or "")
        self.name = str(data.get("name") or "Role")
        self.color = str(data.get("color") or "#99aab5")
        self.color_2 = str(data.get("color_2") or "") or None
        self.gradient_angle = float(data.get("gradient_angle") or 135)
        self.icon_url = str(data.get("icon_url") or "")
        self.position = int(data.get("position") or 0)
        self.permissions = int(data.get("permissions") or 0)
        self.is_default = bool(data.get("is_default"))

    @property
    def mention(self) -> str:
        return f"<@&{self.id}>"

    @property
    def permission_flags(self) -> Permissions:
        return Permissions(self.permissions & int(Permissions.ALL))

    async def edit(self, **fields: Any) -> "Role":
        data = await self._client._http.request(
            "PATCH",
            f"/api/bot-gateway/servers/{_quote(self.server_id)}/roles/{_quote(self.id)}",
            json_body=fields,
        )
        refreshed = data.get("role") or data
        if isinstance(refreshed, Mapping):
            self._update({**self._data, **refreshed})
        return self

    async def delete(self) -> None:
        await self._client._http.request(
            "DELETE",
            f"/api/bot-gateway/servers/{_quote(self.server_id)}/roles/{_quote(self.id)}",
        )

    def __repr__(self) -> str:
        return f"<Role id={self.id!r} name={self.name!r} position={self.position}>"


class Member(User):
    def __init__(self, client: "OrbyteClient", data: Mapping[str, Any], server: Optional["Server"] = None):
        self.server = server
        self.roles: List[Role] = []
        super().__init__(client, data)

    def _update(self, data: Mapping[str, Any]) -> None:
        super()._update(data)
        self.server_id = str(data.get("server_id") or getattr(getattr(self, "server", None), "id", "") or "")
        self.nick = str(data.get("nick") or data.get("display_name") or self.display_name)
        self.member_role = str(data.get("member_role") or "member")
        self.highest_role_position = int(data.get("highest_role_position") or 0)
        self.role_color = str(data.get("role_color") or "")
        self.role_icon_url = str(data.get("role_icon_url") or "")
        self.can_kick = bool(data.get("can_kick"))
        self.joined_at = _optional_int(data.get("joined_at"))
        role_rows = data.get("roles") or data.get("server_roles") or []
        if isinstance(role_rows, str):
            try:
                role_rows = json.loads(role_rows)
            except Exception:
                role_rows = []
        self.roles = [Role(self._client, row, getattr(self, "server", None)) for row in role_rows if isinstance(row, Mapping)]

    @property
    def top_role(self) -> Optional[Role]:
        return max(self.roles, key=lambda role: role.position, default=None)

    async def kick(self, *, reason: Optional[str] = None) -> None:
        await self._client._http.request(
            "DELETE",
            f"/api/bot-gateway/servers/{_quote(self.server_id)}/members/{_quote(self.id)}",
            json_body={"reason": reason} if reason else MISSING,
        )

    async def add_roles(self, *roles: Union[Role, str], reason: Optional[str] = None) -> None:
        for role in roles:
            role_id = role.id if isinstance(role, Role) else str(role)
            await self._client._http.request(
                "PUT",
                f"/api/bot-gateway/servers/{_quote(self.server_id)}/members/{_quote(self.id)}/roles/{_quote(role_id)}",
                json_body={"reason": reason} if reason else {},
            )
        await self._refresh_roles()

    async def remove_roles(self, *roles: Union[Role, str], reason: Optional[str] = None) -> None:
        for role in roles:
            role_id = role.id if isinstance(role, Role) else str(role)
            await self._client._http.request(
                "DELETE",
                f"/api/bot-gateway/servers/{_quote(self.server_id)}/members/{_quote(self.id)}/roles/{_quote(role_id)}",
                json_body={"reason": reason} if reason else MISSING,
            )
        await self._refresh_roles()

    async def _refresh_roles(self) -> None:
        if self.server_id:
            fresh = await self._client.fetch_member(self.server_id, self.id)
            self.roles = fresh.roles
            self._update(fresh._data)


class Server(_Model):
    def _update(self, data: Mapping[str, Any]) -> None:
        super()._update(data)
        self.id = str(data.get("id") or data.get("server_id") or "")
        self.name = str(data.get("name") or data.get("server_name") or "Server")
        self.owner_id = str(data.get("owner_id") or "")
        self.icon_url = str(data.get("icon_url") or "")
        self.banner_url = str(data.get("banner_url") or data.get("banner_image_url") or "")
        self.description = str(data.get("description") or "")
        self.member_count = int(data.get("member_count") or 0)
        self.verification_level = int(data.get("verification_level") or 0)
        self.discovery_enabled = bool(data.get("discovery_enabled"))
        self.channels: List[Channel] = getattr(self, "channels", [])
        self.members: List[Member] = getattr(self, "members", [])
        self.roles: List[Role] = getattr(self, "roles", [])

    def get_channel(self, channel_id: Union[str, int]) -> Optional["Channel"]:
        target = str(channel_id)
        return next((channel for channel in self.channels if channel.id == target), self._client.get_channel(target))

    def get_member(self, user_id: Union[str, int]) -> Optional[Member]:
        target = str(user_id)
        return next((member for member in self.members if member.id == target), None)

    def get_role(self, role_id: Union[str, int]) -> Optional[Role]:
        target = str(role_id)
        return next((role for role in self.roles if role.id == target), None)

    @property
    def me(self) -> Optional[Member]:
        return self.get_member(getattr(self._client.user, "id", "")) if self._client.user else None

    async def fetch_channels(self) -> List["Channel"]:
        data = await self._client._http.request("GET", f"/api/bot-gateway/servers/{_quote(self.id)}/channels")
        self.channels = [self._client._channel_from_data(row, server=self) for row in data.get("channels", [])]
        return list(self.channels)

    async def fetch_members(self) -> List[Member]:
        data = await self._client._http.request("GET", f"/api/bot-gateway/servers/{_quote(self.id)}/members")
        self.members = [self._client._member_from_data(row, server=self) for row in data.get("members", [])]
        return list(self.members)

    async def fetch_member(self, user_id: Union[str, int]) -> Member:
        member = await self._client.fetch_member(self.id, str(user_id))
        for index, current in enumerate(self.members):
            if current.id == member.id:
                self.members[index] = member
                break
        else:
            self.members.append(member)
        return member

    async def fetch_roles(self) -> List[Role]:
        data = await self._client._http.request("GET", f"/api/bot-gateway/servers/{_quote(self.id)}/roles")
        self.roles = [Role(self._client, row, self) for row in data.get("roles", [])]
        return list(self.roles)

    async def create_text_channel(self, name: str, *, category_id: Optional[str] = None, age_restricted: bool = False) -> "Channel":
        return await self.create_channel(name, channel_type="text", category_id=category_id, age_restricted=age_restricted)

    async def create_voice_channel(self, name: str, *, category_id: Optional[str] = None, age_restricted: bool = False) -> "Channel":
        return await self.create_channel(name, channel_type="voice", category_id=category_id, age_restricted=age_restricted)

    async def create_stage_channel(self, name: str, *, category_id: Optional[str] = None, age_restricted: bool = False) -> "Channel":
        return await self.create_channel(name, channel_type="stage", category_id=category_id, age_restricted=age_restricted)

    async def create_forum_channel(self, name: str, *, category_id: Optional[str] = None, age_restricted: bool = False) -> "Channel":
        return await self.create_channel(name, channel_type="forum", category_id=category_id, age_restricted=age_restricted)

    async def create_calendar_channel(self, name: str, *, category_id: Optional[str] = None, age_restricted: bool = False) -> "Channel":
        return await self.create_channel(name, channel_type="calendar", category_id=category_id, age_restricted=age_restricted)

    async def create_channel(
        self,
        name: str,
        *,
        channel_type: str = "text",
        category_id: Optional[str] = None,
        age_restricted: bool = False,
    ) -> "Channel":
        channel_type = str(channel_type or "text").lower()
        if channel_type not in {"text", "voice", "stage", "forum", "calendar"}:
            raise ValueError("channel_type must be text, voice, stage, forum, or calendar")
        data = await self._client._http.request(
            "POST",
            f"/api/bot-gateway/servers/{_quote(self.id)}/channels",
            json_body={
                "name": name,
                "type": channel_type,
                "category_id": category_id,
                "age_restricted": bool(age_restricted),
            },
        )
        channel = self._client._channel_from_data({**data, "server_id": self.id}, server=self)
        if all(existing.id != channel.id for existing in self.channels):
            self.channels.append(channel)
        return channel

    async def create_role(
        self,
        name: str,
        *,
        permissions: Union[int, Permissions] = 0,
        color: str = "#99aab5",
        color_2: Optional[str] = None,
        gradient_angle: float = 135,
        icon_url: Optional[str] = None,
    ) -> Role:
        payload: Dict[str, Any] = {
            "name": name,
            "permissions": int(permissions),
            "color": color,
            "gradient_angle": float(gradient_angle),
        }
        if color_2 is not None:
            payload["color_2"] = color_2
        if icon_url is not None:
            payload["icon_url"] = icon_url
        data = await self._client._http.request(
            "POST", f"/api/bot-gateway/servers/{_quote(self.id)}/roles", json_body=payload
        )
        role_data = data.get("role") or {
            **data, "server_id": self.id, "name": name, "permissions": int(permissions),
            "color": color, "color_2": color_2, "gradient_angle": gradient_angle,
            "icon_url": icon_url or "",
        }
        role = Role(self._client, role_data, self)
        self.roles.append(role)
        return role

    def __repr__(self) -> str:
        return f"<Server id={self.id!r} name={self.name!r}>"


class Channel(_Model):
    def __init__(self, client: "OrbyteClient", data: Mapping[str, Any], server: Optional[Server] = None):
        self.server = server
        super().__init__(client, data)

    def _update(self, data: Mapping[str, Any]) -> None:
        super()._update(data)
        self.id = str(data.get("id") or data.get("channel_id") or "")
        self.server_id = str(data.get("server_id") or getattr(getattr(self, "server", None), "id", "") or "")
        self.name = str(data.get("name") or data.get("channel_name") or "channel")
        self.legacy_type = str(data.get("type") or "text")
        self.channel_kind = str(data.get("channel_kind") or "")
        self.type = self.channel_kind or self.legacy_type or "text"
        self.position = int(data.get("position") or 0)
        self.category_id = str(data.get("category_id") or "") or None
        self.age_restricted = bool(data.get("age_restricted"))

    @property
    def mention(self) -> str:
        return f"<#{self.id}>"

    @property
    def is_nsfw(self) -> bool:
        return self.age_restricted

    @property
    def is_text(self) -> bool:
        return self.type == "text"

    @property
    def is_voice(self) -> bool:
        return self.type == "voice"

    @property
    def is_stage(self) -> bool:
        return self.type == "stage"

    @property
    def is_forum(self) -> bool:
        return self.type == "forum"

    @property
    def is_calendar(self) -> bool:
        return self.type == "calendar"

    async def send(
        self,
        content: str = "",
        *,
        reply_to: Optional[Union["Message", str]] = None,
        files: Optional[Sequence[Any]] = None,
    ) -> "Message":
        reply_id = reply_to.id if isinstance(reply_to, Message) else (str(reply_to) if reply_to else None)
        upload_files = [_coerce_file(item) for item in (files or [])]
        if upload_files:
            data = await self._client._http.request(
                "POST",
                f"/api/bot-gateway/channels/{_quote(self.id)}/messages",
                form_fields={"content": str(content), "reply_to_id": reply_id or ""},
                files=upload_files,
            )
        else:
            data = await self._client._http.request(
                "POST",
                f"/api/bot-gateway/channels/{_quote(self.id)}/messages",
                json_body={"content": str(content), "reply_to_id": reply_id},
            )
        return self._client._message_from_data(data.get("message") or data, channel=self, server=self.server)

    async def send_file(
        self,
        file: Any,
        *,
        content: str = "",
        reply_to: Optional[Union["Message", str]] = None,
    ) -> "Message":
        return await self.send(content, reply_to=reply_to, files=[file])

    async def fetch_message(self, message_id: Union[str, int]) -> "Message":
        return await self._client.fetch_message(str(message_id))

    async def history(
        self,
        *,
        limit: int = 100,
        before: Optional[Union[int, float, "Message"]] = None,
        after: Optional[Union[int, float, "Message"]] = None,
    ) -> List["Message"]:
        remaining = max(1, min(int(limit), 1000))
        result: List[Message] = []
        before_value: Optional[int]
        after_value: Optional[int]
        before_value = int(before.created_at) if isinstance(before, Message) else (int(before) if before is not None else None)
        after_value = int(after.created_at) if isinstance(after, Message) else (int(after) if after is not None else None)

        while remaining > 0:
            page_limit = min(remaining, 100)
            data = await self._client._http.request(
                "GET",
                f"/api/bot-gateway/channels/{_quote(self.id)}/messages",
                params={"limit": page_limit, "before": before_value, "after": after_value},
            )
            rows = data.get("messages", [])
            page = [self._client._message_from_data(row, channel=self, server=self.server) for row in rows]
            if not page:
                break
            result.extend(page)
            remaining -= len(page)
            if after_value is not None or len(page) < page_limit:
                break
            before_value = min(message.created_at for message in page)
        return result[:limit]

    async def edit(
        self,
        *,
        name: Optional[str] = None,
        category_id: Any = MISSING,
        position: Any = MISSING,
        age_restricted: Any = MISSING,
    ) -> "Channel":
        payload: Dict[str, Any] = {}
        if name is not None:
            payload["name"] = name
        if category_id is not MISSING:
            payload["category_id"] = category_id
        if position is not MISSING:
            payload["position"] = int(position)
        if age_restricted is not MISSING:
            payload["age_restricted"] = bool(age_restricted)
        data = await self._client._http.request(
            "PATCH", f"/api/bot-gateway/channels/{_quote(self.id)}", json_body=payload
        )
        row = data.get("channel") or data
        if isinstance(row, Mapping):
            self._update({**self._data, **row})
        return self

    async def delete(self) -> None:
        await self._client._http.request("DELETE", f"/api/bot-gateway/channels/{_quote(self.id)}")
        self._client._channels.pop(self.id, None)
        if self.server:
            self.server.channels = [channel for channel in self.server.channels if channel.id != self.id]

    def __repr__(self) -> str:
        return f"<Channel id={self.id!r} name={self.name!r} type={self.type!r}>"


class DMChannel:
    """A lightweight Direct Message channel available to account-installed bots."""

    def __init__(self, client: "OrbyteClient", dm_id: str):
        self._client = client
        self.id = str(dm_id)
        self.dm_id = self.id
        self.name = "Direct Message"
        self.type = "dm"
        self.server = None
        self.server_id = ""

    async def send(self, content: str = "", *, reply_to: Optional[Union["Message", str]] = None, files: Optional[Sequence[Any]] = None) -> "Message":
        if files:
            raise OrbyteException("Bot DM attachments are not exposed by the current Bot Gateway")
        return await self._client.send_dm(self.id, content, reply_to=reply_to)

    def __repr__(self) -> str:
        return f"<DMChannel id={self.id!r}>"


TextChannel = Channel
VoiceChannel = Channel
StageChannel = Channel
ForumChannel = Channel
CalendarChannel = Channel


class Message(_Model):
    def __init__(
        self,
        client: "OrbyteClient",
        data: Mapping[str, Any],
        *,
        channel: Optional[Union[Channel, "DMChannel"]] = None,
        server: Optional[Server] = None,
    ):
        self.channel = channel
        self.server = server or getattr(channel, "server", None)
        super().__init__(client, data)

    def _update(self, data: Mapping[str, Any]) -> None:
        super()._update(data)
        self.id = str(data.get("id") or data.get("message_id") or "")
        self.channel_id = str(data.get("channel_id") or getattr(getattr(self, "channel", None), "id", "") or "")
        self.server_id = str(data.get("server_id") or getattr(getattr(self, "server", None), "id", "") or "")
        self.dm_id = str(data.get("dm_id") or data.get("conversation_id") or "") or None
        self.content = str(data.get("content") or "")
        self.reply_to_id = str(data.get("reply_to_id") or "") or None
        self.created_at = int(data.get("created_at") or int(time.time() * 1000))
        edited = data.get("edited_at")
        self.edited_at = int(edited) if edited else None
        author_data = data.get("author") if isinstance(data.get("author"), Mapping) else {
            "id": data.get("user_id"),
            "username": data.get("username"),
            "discriminator": data.get("discriminator"),
            "username_migrated": data.get("username_migrated"),
            "previous_username_tag": data.get("previous_username_tag"),
            "display_name": data.get("display_name"),
            "display_name_style": data.get("display_name_style"),
            "avatar_url": data.get("avatar_url"),
            "equipped_decoration": data.get("equipped_decoration"),
            "about": data.get("about"),
            "banner_color_1": data.get("banner_color_1"),
            "banner_color_2": data.get("banner_color_2"),
            "banner_image_url": data.get("banner_image_url"),
            "account_role": data.get("account_role"),
            "is_bot": data.get("is_bot"),
            "bot_id": data.get("bot_id"),
            "server_id": self.server_id,
            "server_roles": data.get("server_roles") or [],
            "member_role": data.get("member_role") or "member",
            "role_color": data.get("role_color"),
            "role_icon_url": data.get("role_icon_url"),
        }
        if self.server_id:
            self.author: Union[Member, User] = self._client._member_from_data(author_data, server=getattr(self, "server", None))
        else:
            self.author = User(self._client, author_data)
        self.attachments = list(data.get("attachments") or [])
        self.files = [Attachment.from_data(row) for row in self.attachments if isinstance(row, Mapping)]
        self.reactions = list(data.get("reactions") or [])
        self.components = list(data.get("components") or data.get("buttons") or [])
        poll_data = data.get("poll") if isinstance(data.get("poll"), Mapping) else None
        self.poll = Poll.from_data(poll_data) if poll_data else None
        self.thread = ThreadSummary.from_message_data(data) if data.get("thread_id") else None
        self.thread_id = self.thread.id if self.thread else None
        self.thread_name = self.thread.name if self.thread else ""
        self.thread_count = self.thread.message_count if self.thread else 0
        self.is_webhook = bool(data.get("is_webhook"))
        self.webhook_id = str(data.get("webhook_id") or "") or None
        self.webhook_embeds = list(data.get("webhook_embeds") or [])

    @property
    def is_dm(self) -> bool:
        return bool(self.dm_id)

    async def reply(self, content: str, *, files: Optional[Sequence[Any]] = None) -> "Message":
        if self.dm_id:
            if files:
                raise OrbyteException("Bot DM attachments are not exposed by the current Bot Gateway")
            return await self._client.send_dm(self.dm_id, content, reply_to=self)
        channel = self.channel or self._client.get_channel(self.channel_id)
        if channel is None:
            channel = await self._client.fetch_channel(self.channel_id)
        return await channel.send(content, reply_to=self, files=files)

    async def edit(self, *, content: str) -> "Message":
        if self.dm_id:
            raise OrbyteException("Editing bot DM messages is not exposed by the current Bot Gateway")
        data = await self._client._http.request(
            "PATCH", f"/api/bot-gateway/messages/{_quote(self.id)}", json_body={"content": content}
        )
        row = data.get("message") or data
        if isinstance(row, Mapping):
            self._update({**self._data, **row})
        return self

    async def delete(self) -> None:
        if self.dm_id:
            raise OrbyteException("Deleting bot DM messages is not exposed by the current Bot Gateway")
        await self._client._http.request("DELETE", f"/api/bot-gateway/messages/{_quote(self.id)}")

    async def add_reaction(self, emoji: str) -> None:
        if self.dm_id:
            raise OrbyteException("Bot DM reactions are not exposed by the current Bot Gateway")
        await self._client._http.request(
            "POST", f"/api/bot-gateway/messages/{_quote(self.id)}/reactions", json_body={"emoji": emoji}
        )

    async def react(self, emoji: str) -> None:
        await self.add_reaction(emoji)

    async def remove_reaction(self, emoji: str) -> None:
        if self.dm_id:
            raise OrbyteException("Bot DM reactions are not exposed by the current Bot Gateway")
        await self._client._http.request(
            "DELETE", f"/api/bot-gateway/messages/{_quote(self.id)}/reactions", json_body={"emoji": emoji}
        )

    async def add_button(self, button: "Button") -> "Button":
        if not isinstance(button, Button):
            raise TypeError("add_button expects an orbyte.Button instance")
        data = await self._client._http.request(
            "POST",
            f"/api/bot-gateway/messages/{_quote(self.id)}/buttons",
            json_body=button.to_dict(),
        )
        component = data.get("button") or button.to_dict()
        self.components = [item for item in self.components if str(item.get("custom_id") or item.get("id")) != button.custom_id]
        self.components.append(dict(component))
        return button

    async def add_buttons(self, *buttons: "Button") -> "Message":
        if len(buttons) > 5:
            raise ValueError("Orbyte messages can have up to 5 bot buttons")
        for button in buttons:
            await self.add_button(button)
        return self

    async def remove_button(self, button: Union["Button", str]) -> None:
        component_id = button.custom_id if isinstance(button, Button) else str(button)
        await self._client._http.request(
            "DELETE",
            f"/api/bot-gateway/messages/{_quote(self.id)}/buttons/{_quote(component_id)}",
        )
        self.components = [item for item in self.components if str(item.get("custom_id") or item.get("id")) != component_id]

    def __repr__(self) -> str:
        shortened = self.content.replace("\n", " ")[:40]
        return f"<Message id={self.id!r} author={self.author!r} content={shortened!r}>"


class _Colors:
    """Simple Orbyte button color names."""
    green = "green"
    blue = "blue"
    blurple = "blue"
    red = "red"
    gray = "gray"
    grey = "gray"
    purple = "purple"


colors = _Colors()

# Buttons are recreated when the bot process starts, while the actual button
# attached to a message is persisted by Orbyte's backend.  A deterministic
# callback ID lets old messages continue routing clicks after a restart.
_BUTTON_CALLBACKS: Dict[str, Callable[..., Any]] = {}


def _stable_button_id(callback: Optional[Callable[..., Any]], title: str) -> str:
    if callback is not None:
        source = f"{getattr(callback, '__module__', '')}:{getattr(callback, '__qualname__', getattr(callback, '__name__', 'button'))}"
    else:
        source = f"button:{title}"
    digest = hashlib.sha256(source.encode("utf-8")).hexdigest()[:20]
    return f"btn_{digest}"


def _resolve_button_callback(custom_id: str) -> Optional[Callable[..., Any]]:
    callback = _BUTTON_CALLBACKS.get(custom_id)
    if callback is not None:
        return callback
    # Fallback for buttons that were originally constructed inside a command:
    # after a restart the Button object may not have been recreated yet, but a
    # normal module-level callback function still exists. Resolve it lazily by
    # the same deterministic callback ID. This keeps old message buttons alive.
    for module in list(sys.modules.values()):
        namespace = getattr(module, "__dict__", None)
        if not namespace:
            continue
        for value in namespace.values():
            if not callable(value):
                continue
            try:
                if _stable_button_id(value, "") == custom_id:
                    _BUTTON_CALLBACKS[custom_id] = value
                    return value
            except Exception:
                continue
    return None


@dataclass
class Button:
    title: str
    color: str = colors.gray
    on_click: Optional[Callable[..., Any]] = None
    custom_id: Optional[str] = None
    disabled: bool = False

    def __post_init__(self) -> None:
        self.title = str(self.title or "Button").strip()[:80] or "Button"
        self.color = str(self.color or colors.gray).lower().strip()
        if self.color not in {"green", "blue", "red", "gray", "purple"}:
            raise ValueError("Button color must be green, blue, red, gray, or purple")
        if self.on_click is not None and not callable(self.on_click):
            raise TypeError("on_click must be a function, e.g. on_click=button_clicked (without parentheses)")
        self.custom_id = str(self.custom_id or _stable_button_id(self.on_click, self.title)).strip()[:100]
        if not self.custom_id:
            raise ValueError("Button custom_id cannot be empty")
        if self.on_click is not None:
            _BUTTON_CALLBACKS[self.custom_id] = self.on_click

    def to_dict(self) -> Dict[str, Any]:
        return {
            "title": self.title,
            "color": self.color,
            "custom_id": self.custom_id,
            "disabled": bool(self.disabled),
        }


class ButtonContext:
    """Context passed to a persistent Orbyte button callback."""

    def __init__(self, client: "OrbyteClient", payload: Mapping[str, Any]):
        self.bot = client
        self.client = client
        self.custom_id = str(payload.get("custom_id") or "")
        self.button = dict(payload.get("button") or {})
        self.server_id = str(payload.get("server_id") or "")
        self.channel_id = str(payload.get("channel_id") or "")
        self.dm_id = str(payload.get("dm_id") or "")
        self.server = client.get_server(self.server_id) if self.server_id else None
        self.guild = self.server
        self.channel = client.get_channel(self.channel_id) if self.channel_id else None
        author_data = payload.get("author") if isinstance(payload.get("author"), Mapping) else {"id": payload.get("user_id")}
        self.author = client._member_from_data({**author_data, "server_id": self.server_id}, server=self.server) if self.server_id else User(client, author_data)
        message_data = payload.get("message") if isinstance(payload.get("message"), Mapping) else {
            "id": payload.get("message_id"),
            "channel_id": self.channel_id,
            "server_id": self.server_id,
            "content": payload.get("message_content") or "",
        }
        self.message = client._message_from_data(message_data, channel=self.channel, server=self.server)

    async def send(self, content: str) -> "Message":
        if self.dm_id:
            data = await self.client._http.request(
                "POST",
                "/api/bot-gateway/messages",
                json_body={"dm_id": self.dm_id, "content": str(content)},
            )
            row = data.get("message") or {
                "id": data.get("id"),
                "conversation_id": self.dm_id,
                "content": str(content),
                "user_id": getattr(self.client.user, "id", ""),
                "created_at": data.get("created_at"),
            }
            return self.client._message_from_data(row)
        if self.channel is None and self.channel_id:
            self.channel = await self.client.fetch_channel(self.channel_id)
        if self.channel is None:
            raise OrbyteException("This button context has no channel")
        return await self.channel.send(str(content))

    async def reply(self, content: str) -> "Message":
        if self.dm_id:
            data = await self.client._http.request(
                "POST",
                "/api/bot-gateway/messages",
                json_body={"dm_id": self.dm_id, "content": str(content), "reply_to_id": self.message.id},
            )
            row = data.get("message") or {
                "id": data.get("id"),
                "conversation_id": self.dm_id,
                "content": str(content),
                "user_id": getattr(self.client.user, "id", ""),
                "reply_to_id": self.message.id,
                "created_at": data.get("created_at"),
            }
            return self.client._message_from_data(row)
        return await self.message.reply(str(content))



@dataclass
class Reaction:
    emoji: str
    message: Message
    user: User


class Context:
    def __init__(
        self,
        client: "OrbyteClient",
        message: Message,
        *,
        command: Optional["_Command"] = None,
        args: str = "",
        invocation: str = "prefix",
    ):
        self.bot = client
        self.client = client
        self.message = message
        self.command = command
        self.args = args
        self.invocation = invocation
        self.author = message.author
        self.channel = message.channel
        self.server = message.server
        self.guild = message.server
        self.dm_id = message.dm_id

    @property
    def is_dm(self) -> bool:
        return bool(self.dm_id)

    async def send(self, content: str = "", *, files: Optional[Sequence[Any]] = None) -> Message:
        if self.channel is None:
            if self.dm_id:
                if files:
                    raise OrbyteException("Bot DM attachments are not exposed by the current Bot Gateway")
                return await self.client.send_dm(self.dm_id, content)
            raise OrbyteException("This context has no channel")
        return await self.channel.send(content, files=files)

    async def reply(self, content: str, *, files: Optional[Sequence[Any]] = None) -> Message:
        return await self.message.reply(content, files=files)


def check(predicate: Callable[["Context"], Any]) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """Run a command only when predicate(ctx), sync or async, is true. Goes below @bot.command()."""
    def decorator(callback: Callable[..., Any]) -> Callable[..., Any]:
        callback.__dict__.setdefault("__orbyte_checks__", []).append(predicate)
        return callback
    return decorator


def server_only() -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    def predicate(ctx: "Context") -> bool:
        if ctx.is_dm:
            raise CheckFailure("This command only works in a server.")
        return True
    return check(predicate)


def dm_only() -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    def predicate(ctx: "Context") -> bool:
        if not ctx.is_dm:
            raise CheckFailure("This command only works in a direct message.")
        return True
    return check(predicate)


def has_role(*names: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """Allow members with at least one of these roles, by name or ID."""
    wanted = {str(name).lower() for name in names}

    async def predicate(ctx: "Context") -> bool:
        if ctx.server is None:
            raise CheckFailure("This command only works in a server.")
        member = await ctx.client.fetch_member(ctx.server.id, ctx.author.id)
        held = {str(value).lower() for role in getattr(member, "roles", []) for value in (getattr(role, "name", role), getattr(role, "id", role))}
        if not wanted & held:
            raise CheckFailure(f"You need one of these roles: {', '.join(names)}.")
        return True
    return check(predicate)


def cooldown(uses: int, per: float) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """Let each person run the command `uses` times every `per` seconds."""
    history: Dict[str, List[float]] = {}

    def predicate(ctx: "Context") -> bool:
        now = time.monotonic()
        recent = [moment for moment in history.get(ctx.author.id, []) if now - moment < per]
        if len(recent) >= uses:
            raise CommandOnCooldown(per - (now - recent[0]))
        history[ctx.author.id] = recent + [now]
        return True
    return check(predicate)


@dataclass
class _Command:
    callback: Callable[..., Awaitable[Any]]
    name: str
    description: str = ""
    aliases: Tuple[str, ...] = field(default_factory=tuple)
    enable_prefix: bool = True
    enable_slash: bool = True

    async def invoke(self, ctx: Context) -> Any:
        for predicate in getattr(self.callback, "__orbyte_checks__", []):
            if not await _maybe_await(predicate(ctx)):
                raise CheckFailure("You cannot use this command here.")
        args = shlex.split(ctx.args) if ctx.args.strip() else []
        signature = inspect.signature(self.callback)
        parameters = list(signature.parameters.values())
        try:
            resolved_hints = get_type_hints(self.callback)
        except Exception:
            resolved_hints = {}
        if not parameters:
            return await _maybe_await(self.callback())

        positional: List[Any] = [ctx]
        keyword: Dict[str, Any] = {}
        cursor = 0
        for parameter in parameters[1:]:
            if parameter.kind == inspect.Parameter.VAR_POSITIONAL:
                converted = [_convert_argument(value, resolved_hints.get(parameter.name, parameter.annotation), parameter.name) for value in args[cursor:]]
                positional.extend(converted)
                cursor = len(args)
                continue
            if parameter.kind == inspect.Parameter.KEYWORD_ONLY:
                raw = " ".join(args[cursor:])
                if not raw and parameter.default is inspect.Parameter.empty:
                    raise MissingRequiredArgument(parameter.name)
                if raw:
                    keyword[parameter.name] = _convert_argument(raw, resolved_hints.get(parameter.name, parameter.annotation), parameter.name)
                elif parameter.default is not inspect.Parameter.empty:
                    keyword[parameter.name] = parameter.default
                cursor = len(args)
                continue
            if cursor >= len(args):
                if parameter.default is inspect.Parameter.empty:
                    raise MissingRequiredArgument(parameter.name)
                positional.append(parameter.default)
                continue
            positional.append(_convert_argument(args[cursor], resolved_hints.get(parameter.name, parameter.annotation), parameter.name))
            cursor += 1
        return await _maybe_await(self.callback(*positional, **keyword))


class OrbyteClient:
    """discord.py-style Orbyte bot client using the Bot Gateway HTTP API."""

    def __init__(
        self,
        *,
        command_prefix: str = "!",
        api_base: Optional[str] = None,
        beta: bool = False,
        intents: Optional[Intents] = None,
        poll_interval: float = 1.5,
        request_timeout: float = 20.0,
        cursor_path: Optional[Union[str, Path]] = None,
        ignore_self: bool = True,
    ):
        self.command_prefix = str(command_prefix or "!")
        self.api_base = str(api_base or os.environ.get("ORBYTE_API_BASE") or (BETA_API_BASE if beta else DEFAULT_API_BASE)).rstrip("/")
        self.intents = intents or Intents.default()
        self.poll_interval = max(0.5, float(poll_interval))
        self.request_timeout = max(3.0, float(request_timeout))
        self.ignore_self = bool(ignore_self)
        self.cursor_path = Path(cursor_path).expanduser() if cursor_path else None
        # The event request stays open for up to 20 s, so the limit has to be longer than that.
        self._http = _HTTPClient(self.api_base, timeout=max(35.0, self.request_timeout))
        self._events: Dict[str, List[Callable[..., Any]]] = {}
        self._commands: Dict[str, _Command] = {}
        self._primary_commands: List[_Command] = []
        self._servers: Dict[str, Server] = {}
        self._channels: Dict[str, Channel] = {}
        self._members: Dict[Tuple[str, str], Member] = {}
        self._closed = False
        self._ready: Optional[asyncio.Event] = None
        self._waiters: List[Tuple[str, Callable[..., Any], "asyncio.Future[Any]"]] = []
        self._running: set = set()
        self._loops: List[Any] = []
        self._cursor = 0
        self._token_fingerprint = ""
        self.user: Optional[User] = None
        self.application: Dict[str, Any] = {}

    @property
    def guilds(self) -> List[Server]:
        return list(self._servers.values())

    @property
    def servers(self) -> List[Server]:
        return self.guilds

    @property
    def is_ready(self) -> bool:
        return self._ready is not None and self._ready.is_set()

    def get_server(self, server_id: Union[str, int]) -> Optional[Server]:
        return self._servers.get(str(server_id))

    def get_guild(self, guild_id: Union[str, int]) -> Optional[Server]:
        return self.get_server(guild_id)

    def get_channel(self, channel_id: Union[str, int]) -> Optional[Channel]:
        return self._channels.get(str(channel_id))

    def get_dm_channel(self, dm_id: Union[str, int]) -> "DMChannel":
        return DMChannel(self, str(dm_id))

    def get_user(self, user_id: Union[str, int]) -> Optional[User]:
        target = str(user_id)
        if self.user and self.user.id == target:
            return self.user
        for (_, member_id), member in self._members.items():
            if member_id == target:
                return member
        return None

    def get_command(self, name: str) -> Optional["_Command"]:
        return self._commands.get(str(name or "").strip().lower())

    def remove_command(self, name: str) -> Optional["_Command"]:
        key = str(name or "").strip().lower()
        command = self._commands.get(key)
        if command is None:
            return None
        for registered_name, registered in list(self._commands.items()):
            if registered is command:
                self._commands.pop(registered_name, None)
        if command in self._primary_commands:
            self._primary_commands.remove(command)
        return command

    def event(self, callback: Callable[..., Any]) -> Callable[..., Any]:
        self._events.setdefault(callback.__name__, []).append(callback)
        return callback

    def listen(self, name: Optional[str] = None) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
        def decorator(callback: Callable[..., Any]) -> Callable[..., Any]:
            self._events.setdefault(name or callback.__name__, []).append(callback)
            return callback
        return decorator

    def command(
        self,
        name: Optional[str] = None,
        *,
        description: str = "",
        aliases: Optional[Sequence[str]] = None,
        enable_prefix: bool = True,
        enable_slash: bool = True,
    ) -> Callable[[Callable[..., Awaitable[Any]]], Callable[..., Awaitable[Any]]]:
        def decorator(callback: Callable[..., Awaitable[Any]]) -> Callable[..., Awaitable[Any]]:
            command_name = _normalise_command_name(name or callback.__name__)
            alias_names = tuple(_normalise_command_name(alias) for alias in (aliases or []))
            command = _Command(
                callback=callback,
                name=command_name,
                description=str(description or "")[:100],
                aliases=alias_names,
                enable_prefix=bool(enable_prefix),
                enable_slash=bool(enable_slash),
            )
            if command_name in self._commands:
                raise ValueError(f"Command {command_name!r} is already registered")
            self._primary_commands.append(command)
            self._commands[command_name] = command
            for alias in alias_names:
                if alias in self._commands:
                    raise ValueError(f"Command alias {alias!r} is already registered")
                self._commands[alias] = command
            return callback
        return decorator

    async def fetch_application(self) -> Dict[str, Any]:
        data = await self._http.request("GET", "/api/bot-gateway/me")
        application = data.get("bot") or data
        if isinstance(application, Mapping):
            self.application = dict(application)
        return dict(self.application)

    async def set_avatar(
        self,
        image: Union[bytes, bytearray, str, Path],
        *,
        content_type: Optional[str] = None,
    ) -> str:
        if isinstance(image, (str, Path)):
            path = Path(image).expanduser()
            raw = path.read_bytes()
            guessed = mimetypes.guess_type(path.name)[0]
            content_type = content_type or guessed
        else:
            raw = bytes(image)
        if not raw:
            raise ValueError("Avatar image is empty")
        if len(raw) > 2 * 1024 * 1024:
            raise PayloadTooLarge(413, "Bot avatars must be 2 MB or smaller")
        content_type = str(content_type or "image/png").lower()
        if content_type == "image/jpg":
            content_type = "image/jpeg"
        if content_type not in {"image/png", "image/jpeg", "image/gif", "image/webp"}:
            raise ValueError("Bot avatar must be PNG, JPEG, GIF, or WebP")
        data = await self._http.request(
            "POST",
            "/api/bot-gateway/avatar",
            json_body={"content_type": content_type, "data": base64.b64encode(raw).decode("ascii")},
        )
        avatar_url = str(data.get("avatar_url") or "")
        if self.user:
            self.user.avatar_url = avatar_url
            self.user._data["avatar_url"] = avatar_url
        self.application["avatar_url"] = avatar_url
        return avatar_url

    async def remove_avatar(self) -> None:
        await self._http.request("DELETE", "/api/bot-gateway/avatar")
        if self.user:
            self.user.avatar_url = ""
            self.user._data["avatar_url"] = ""
        self.application["avatar_url"] = ""

    async def send_dm(
        self,
        dm_id: Union[str, int],
        content: str,
        *,
        reply_to: Optional[Union[Message, str]] = None,
    ) -> Message:
        reply_id = reply_to.id if isinstance(reply_to, Message) else (str(reply_to) if reply_to else None)
        data = await self._http.request(
            "POST",
            "/api/bot-gateway/messages",
            json_body={"dm_id": str(dm_id), "content": str(content), "reply_to_id": reply_id},
        )
        row = data.get("message") if isinstance(data.get("message"), Mapping) else {
            "id": data.get("id"),
            "dm_id": data.get("dm_id") or str(dm_id),
            "conversation_id": data.get("dm_id") or str(dm_id),
            "content": str(content),
            "reply_to_id": reply_id,
            "created_at": data.get("created_at") or int(time.time() * 1000),
            "author": self.user.raw if self.user else {"is_bot": True},
        }
        return self._message_from_data(row, channel=DMChannel(self, str(dm_id)))

    async def fetch_server(self, server_id: Union[str, int]) -> Server:
        data = await self._http.request("GET", f"/api/bot-gateway/servers/{_quote(server_id)}")
        return self._server_from_data(data.get("server") or data)

    async def fetch_guild(self, guild_id: Union[str, int]) -> Server:
        return await self.fetch_server(guild_id)

    async def fetch_servers(self) -> List[Server]:
        data = await self._http.request("GET", "/api/bot-gateway/servers")
        return [self._server_from_data(row) for row in data.get("servers", [])]

    async def fetch_channel(self, channel_id: Union[str, int]) -> Channel:
        data = await self._http.request("GET", f"/api/bot-gateway/channels/{_quote(channel_id)}")
        return self._channel_from_data(data.get("channel") or data)

    async def fetch_member(self, server_id: Union[str, int], user_id: Union[str, int]) -> Member:
        server = self.get_server(server_id) or await self.fetch_server(server_id)
        data = await self._http.request(
            "GET", f"/api/bot-gateway/servers/{_quote(server_id)}/members/{_quote(user_id)}"
        )
        return self._member_from_data(data.get("member") or data, server=server)

    async def fetch_message(self, message_id: Union[str, int]) -> Message:
        data = await self._http.request("GET", f"/api/bot-gateway/messages/{_quote(message_id)}")
        return self._message_from_data(data.get("message") or data)

    async def wait_until_ready(self) -> None:
        while self._ready is None:
            await asyncio.sleep(0.05)
        await self._ready.wait()

    async def close(self) -> None:
        self._closed = True
        if self._ready is not None:
            self._ready.clear()
        for item in self._loops:
            item.cancel()

    async def wait_for(self, event: str, *, check: Optional[Callable[..., Any]] = None, timeout: Optional[float] = None) -> Any:
        """Wait for the next event, such as wait_for("message", check=lambda m: m.author == ctx.author, timeout=30).

        Raises asyncio.TimeoutError when nothing matching arrives in time.
        """
        future: "asyncio.Future[Any]" = asyncio.get_running_loop().create_future()
        entry = (event if event.startswith("on_") else f"on_{event}", check or (lambda *_: True), future)
        self._waiters.append(entry)
        try:
            return await asyncio.wait_for(future, timeout)
        finally:
            if entry in self._waiters:
                self._waiters.remove(entry)

    def loop(self, *, seconds: float = 0, minutes: float = 0, hours: float = 0) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
        """Repeat a function while the bot runs, starting once it is ready."""
        every = seconds + minutes * 60 + hours * 3600
        if every <= 0:
            raise ValueError("Say how often to run, for example @bot.loop(minutes=5)")

        def decorator(callback: Callable[..., Any]) -> Callable[..., Any]:
            async def repeat() -> None:
                while not self._closed:
                    try:
                        await _maybe_await(callback())
                    except Exception as exc:
                        await self._dispatch("on_error", callback.__name__, exc)
                        if not self._events.get("on_error"):
                            traceback.print_exc()
                    await asyncio.sleep(every)
            self._events.setdefault("__ready__", []).append(lambda: self._loops.append(asyncio.ensure_future(repeat())))
            return callback
        return decorator

    def add_help_command(self, name: str = "help") -> None:
        """Add a command that lists the others."""
        async def help_command(ctx: Context) -> None:
            lines = [f"**{self.command_prefix}{item.name}**" + (f" - {item.description}" if item.description else "") for item in self._primary_commands]
            await ctx.reply("\n".join(lines))
        self.command(name, description="Lists the commands")(help_command)

    def _spawn(self, work: Awaitable[Any]) -> None:
        # Commands run beside the event loop, so one that waits for a reply does not stop the next event.
        task = asyncio.ensure_future(work)
        self._running.add(task)
        task.add_done_callback(self._running.discard)

    async def start(self, token: Optional[str] = None) -> None:
        token = str(token or os.environ.get("ORBYTE_BOT_TOKEN") or "").strip()
        if not token or token == "PASTE_ORBYTE_BOT_TOKEN_HERE":
            raise ValueError("No bot token. Set ORBYTE_BOT_TOKEN, or pass it to bot.run(...)")
        self._ready = asyncio.Event()
        self._http.token = token
        self._token_fingerprint = hashlib.sha256(token.encode("utf-8")).hexdigest()[:12]
        if self.cursor_path is None:
            self.cursor_path = Path(f".orbyte_cursor_{self._token_fingerprint}.txt")
        self._cursor = self._load_cursor()
        await self._bootstrap()
        await self._register_commands()
        self._closed = False
        self._ready.set()
        await self._dispatch("__ready__")
        await self._dispatch("on_ready")
        await self._poll_loop()

    def run(self, token: Optional[str] = None) -> None:
        """Connect and keep running until stopped. Reads ORBYTE_BOT_TOKEN when no token is given."""
        try:
            asyncio.run(self.start(token))
        except KeyboardInterrupt:
            pass

    async def _bootstrap(self) -> None:
        data = await self._http.request("GET", "/api/bot-gateway/bootstrap")
        self.application = dict(data.get("bot") or {})
        user_data = data.get("user") or {
            "id": self.application.get("bot_user_id"),
            "username": self.application.get("name"),
            "display_name": self.application.get("name"),
            "is_bot": True,
            "bot_id": self.application.get("id"),
        }
        user_data = {**user_data, "is_bot": True, "bot_id": self.application.get("id")}
        self.user = User(self, user_data)
        self._servers.clear()
        self._channels.clear()
        self._members.clear()
        for row in data.get("servers", []):
            self._server_from_data(row)
        for row in data.get("channels", []):
            self._channel_from_data(row)
        roles_by_server: Dict[str, List[Role]] = {}
        for row in data.get("roles", []):
            server = self.get_server(str(row.get("server_id") or ""))
            role = Role(self, row, server)
            roles_by_server.setdefault(role.server_id, []).append(role)
        for server_id, roles in roles_by_server.items():
            server = self.get_server(server_id)
            if server:
                server.roles = roles
        for channel in self._channels.values():
            server = self.get_server(channel.server_id)
            if server and all(existing.id != channel.id for existing in server.channels):
                server.channels.append(channel)

    async def _register_commands(self) -> None:
        rows: List[Dict[str, Any]] = []
        for command in self._primary_commands:
            rows.append({
                "name": command.name,
                "description": command.description,
                "enable_prefix": command.enable_prefix,
                "enable_slash": command.enable_slash,
            })
            for alias in command.aliases:
                rows.append({
                    "name": alias,
                    "description": f"Alias for {command.name}"[:100],
                    "enable_prefix": command.enable_prefix,
                    "enable_slash": command.enable_slash,
                })
        await self._http.request("PUT", "/api/bot-gateway/commands", json_body={"commands": rows})

    async def _poll_loop(self) -> None:
        backoff = self.poll_interval
        while not self._closed:
            try:
                data = await self._http.request(
                    "GET", "/api/bot-gateway/events", params={"after": self._cursor, "wait": 20}
                )
                events = list(data.get("events") or [])
                for event in events:
                    event_id = int(event.get("id") or 0)
                    try:
                        await self._handle_gateway_event(event)
                    except Exception as exc:
                        await self._dispatch("on_error", str(event.get("type") or "unknown"), exc)
                        if not self._events.get("on_error"):
                            traceback.print_exc()
                    finally:
                        if event_id > self._cursor:
                            self._cursor = event_id
                            self._save_cursor()
                returned_cursor = int(data.get("cursor") or self._cursor)
                if returned_cursor > self._cursor:
                    self._cursor = returned_cursor
                    self._save_cursor()
                backoff = self.poll_interval
                if not events:
                    await asyncio.sleep(self.poll_interval)
            except RateLimited as exc:
                await asyncio.sleep(max(exc.retry_after, backoff))
                backoff = min(backoff * 2, 30.0)
            except Unauthorized:
                raise
            except Exception as exc:
                await self._dispatch("on_disconnect", exc)
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 30.0)
                try:
                    await self._bootstrap()
                    await self._dispatch("on_resumed")
                except Exception:
                    pass

    async def _handle_gateway_event(self, event: Mapping[str, Any]) -> None:
        event_type = str(event.get("type") or "")
        payload = event.get("payload") if isinstance(event.get("payload"), Mapping) else {}
        if event_type == "command" and self.intents.commands:
            await self._handle_command(payload)
            return
        if event_type == "dm_command" and self.intents.commands and self.intents.dm_commands:
            await self._handle_dm_command(payload)
            return
        if event_type in {"message_create", "message_update"} and self.intents.messages:
            message_data = payload.get("message") if isinstance(payload.get("message"), Mapping) else payload
            message = self._message_from_data(message_data)
            if self.ignore_self and self.user and message.author.id == self.user.id:
                return
            await self._dispatch("on_message" if event_type == "message_create" else "on_message_edit", message)
            return
        if event_type == "message_delete" and self.intents.messages:
            await self._dispatch("on_message_delete", dict(payload))
            return
        if event_type in {"reaction_add", "reaction_remove"} and self.intents.reactions:
            message_data = payload.get("message") if isinstance(payload.get("message"), Mapping) else {
                "id": payload.get("message_id"), "channel_id": payload.get("channel_id"), "server_id": payload.get("server_id")
            }
            message = self._message_from_data(message_data)
            user_data = payload.get("user") if isinstance(payload.get("user"), Mapping) else {"id": payload.get("user_id")}
            server_id = str(payload.get("server_id") or message.server_id or "")
            user: User = self._member_from_data({**user_data, "server_id": server_id}, server=self.get_server(server_id)) if server_id else User(self, user_data)
            reaction = Reaction(str(payload.get("emoji") or ""), message, user)
            await self._dispatch("on_reaction_add" if event_type == "reaction_add" else "on_reaction_remove", reaction, user)
            return
        if event_type in {"member_join", "member_remove"} and self.intents.members:
            server_id = str(payload.get("server_id") or "")
            server = self.get_server(server_id) or (await self.fetch_server(server_id) if server_id else None)
            member_data = payload.get("member") if isinstance(payload.get("member"), Mapping) else {
                "id": payload.get("user_id"), "server_id": server_id
            }
            member = self._member_from_data(member_data, server=server)
            await self._dispatch("on_member_join" if event_type == "member_join" else "on_member_remove", member)
            if event_type == "member_remove":
                self._members.pop((server_id, member.id), None)
                if server:
                    server.members = [current for current in server.members if current.id != member.id]
            return
        if event_type in {"channel_create", "channel_update", "channel_delete"} and self.intents.channels:
            if event_type == "channel_delete":
                channel_id = str(payload.get("channel_id") or payload.get("id") or "")
                channel = self._channels.pop(channel_id, None)
                await self._dispatch("on_channel_delete", channel or dict(payload))
            else:
                channel_data = payload.get("channel") if isinstance(payload.get("channel"), Mapping) else payload
                channel = self._channel_from_data(channel_data)
                await self._dispatch("on_channel_create" if event_type == "channel_create" else "on_channel_update", channel)
            return
        if event_type == "button_click":
            ctx = ButtonContext(self, payload)
            callback = _resolve_button_callback(ctx.custom_id)
            await self._dispatch("on_button_click", ctx)
            if callback is not None:
                try:
                    await _maybe_await(callback(ctx))
                except Exception as exc:
                    await self._dispatch("on_error", "button_click", exc)
                    if not self._events.get("on_error"):
                        traceback.print_exc()
            return
        await self._dispatch("on_raw_event", event_type, dict(payload))

    async def _invoke_command_context(self, command: "_Command", ctx: Context) -> None:
        await self._dispatch("on_command", ctx)
        try:
            await command.invoke(ctx)
        except CommandError as exc:
            await self._dispatch("on_command_error", ctx, exc)
            if not self._events.get("on_command_error"):
                try:
                    await ctx.reply(str(exc))
                except Exception:
                    pass
        except Exception as exc:
            await self._dispatch("on_command_error", ctx, exc)
            if not self._events.get("on_command_error"):
                traceback.print_exc()
        else:
            await self._dispatch("on_command_completion", ctx)

    async def _handle_command(self, payload: Mapping[str, Any]) -> None:
        command_name = _normalise_command_name(str(payload.get("command") or ""))
        command = self._commands.get(command_name)
        if command is None:
            return
        server_id = str(payload.get("server_id") or "")
        channel_id = str(payload.get("channel_id") or "")
        server = self.get_server(server_id)
        if server is None and server_id:
            try:
                server = await self.fetch_server(server_id)
            except HTTPException:
                server = None
        channel = self.get_channel(channel_id)
        if channel is None and channel_id:
            channel = self._channel_from_data({
                "id": channel_id,
                "name": payload.get("channel_name") or "channel",
                "server_id": server_id,
            }, server=server)
        author_data = payload.get("author") if isinstance(payload.get("author"), Mapping) else {}
        author_data = {**author_data, "server_id": server_id}
        message = self._message_from_data({
            "id": payload.get("message_id"),
            "channel_id": channel_id,
            "server_id": server_id,
            "content": payload.get("content") or "",
            "created_at": payload.get("created_at") or int(time.time() * 1000),
            "author": author_data,
        }, channel=channel, server=server)
        ctx = Context(
            self,
            message,
            command=command,
            args=str(payload.get("args") or ""),
            invocation=str(payload.get("invocation") or "prefix"),
        )
        self._spawn(self._invoke_command_context(command, ctx))

    async def _handle_dm_command(self, payload: Mapping[str, Any]) -> None:
        command_name = _normalise_command_name(str(payload.get("command") or ""))
        command = self._commands.get(command_name)
        if command is None:
            return
        dm_id = str(payload.get("dm_id") or "")
        if not dm_id:
            return
        channel = DMChannel(self, dm_id)
        author_data = payload.get("author") if isinstance(payload.get("author"), Mapping) else {"id": payload.get("user_id")}
        message = self._message_from_data({
            "id": payload.get("message_id"),
            "dm_id": dm_id,
            "conversation_id": dm_id,
            "content": payload.get("content") or "",
            "created_at": payload.get("created_at") or int(time.time() * 1000),
            "author": author_data,
        }, channel=channel)
        ctx = Context(
            self,
            message,
            command=command,
            args=str(payload.get("args") or ""),
            invocation=str(payload.get("invocation") or "slash"),
        )
        await self._dispatch("on_dm_command", ctx)
        self._spawn(self._invoke_command_context(command, ctx))

    async def _dispatch(self, event_name: str, *args: Any) -> None:
        for entry in list(self._waiters):
            name, wanted, future = entry
            if name != event_name or future.done():
                continue
            try:
                if await _maybe_await(wanted(*args)):
                    self._waiters.remove(entry)
                    future.set_result(args[0] if len(args) == 1 else args)
            except Exception as exc:
                future.set_exception(exc)
        callbacks = list(self._events.get(event_name, []))
        for callback in callbacks:
            try:
                await _maybe_await(callback(*args))
            except Exception:
                if event_name == "on_error":
                    traceback.print_exc()
                    continue
                error_handlers = list(self._events.get("on_error", []))
                if error_handlers:
                    for handler in error_handlers:
                        await _maybe_await(handler(event_name, sys.exc_info()[1]))
                else:
                    traceback.print_exc()

    def _server_from_data(self, data: Mapping[str, Any]) -> Server:
        server_id = str(data.get("id") or data.get("server_id") or "")
        current = self._servers.get(server_id)
        if current:
            current._update(data)
            return current
        server = Server(self, data)
        self._servers[server.id] = server
        return server

    def _channel_from_data(self, data: Mapping[str, Any], server: Optional[Server] = None) -> Channel:
        channel_id = str(data.get("id") or data.get("channel_id") or "")
        server_id = str(data.get("server_id") or getattr(server, "id", "") or "")
        server = server or self.get_server(server_id)
        current = self._channels.get(channel_id)
        merged = {**data, "server_id": server_id}
        if current:
            current.server = server or current.server
            current._update(merged)
            channel = current
        else:
            channel = Channel(self, merged, server=server)
            self._channels[channel.id] = channel
        if server and all(existing.id != channel.id for existing in server.channels):
            server.channels.append(channel)
        return channel

    def _member_from_data(self, data: Mapping[str, Any], server: Optional[Server] = None) -> Member:
        server_id = str(data.get("server_id") or getattr(server, "id", "") or "")
        user_id = str(data.get("id") or data.get("user_id") or "")
        server = server or self.get_server(server_id)
        key = (server_id, user_id)
        merged = {**data, "server_id": server_id}
        current = self._members.get(key)
        if current:
            current.server = server or current.server
            current._update(merged)
            member = current
        else:
            member = Member(self, merged, server=server)
            self._members[key] = member
        if server and all(existing.id != member.id for existing in server.members):
            server.members.append(member)
        return member

    def _message_from_data(
        self,
        data: Mapping[str, Any],
        *,
        channel: Optional[Union[Channel, "DMChannel"]] = None,
        server: Optional[Server] = None,
    ) -> Message:
        channel_id = str(data.get("channel_id") or (getattr(channel, "id", "") if isinstance(channel, Channel) else "") or "")
        server_id = str(data.get("server_id") or getattr(server, "id", "") or "")
        dm_id = str(data.get("dm_id") or data.get("conversation_id") or "")
        if dm_id and channel is None:
            channel = DMChannel(self, dm_id)
        if channel_id:
            channel = channel if isinstance(channel, Channel) else self.get_channel(channel_id)
        server = server or self.get_server(server_id) or getattr(channel, "server", None)
        if channel is None and channel_id:
            channel = self._channel_from_data({"id": channel_id, "server_id": server_id}, server=server)
        return Message(
            self,
            {**data, "channel_id": channel_id, "server_id": server_id, "dm_id": dm_id or data.get("dm_id")},
            channel=channel,
            server=server,
        )

    def _load_cursor(self) -> int:
        if not self.cursor_path:
            return 0
        try:
            return max(0, int(self.cursor_path.read_text(encoding="utf-8").strip()))
        except (OSError, ValueError):
            return 0

    def _save_cursor(self) -> None:
        if not self.cursor_path:
            return
        try:
            self.cursor_path.write_text(str(self._cursor), encoding="utf-8")
        except OSError:
            pass


Client = OrbyteClient
Bot = OrbyteClient
Guild = Server



def _optional_int(value: Any) -> Optional[int]:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _json_list(value: Any) -> List[Any]:
    if isinstance(value, list):
        return list(value)
    if isinstance(value, tuple):
        return list(value)
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return list(parsed) if isinstance(parsed, list) else []
        except Exception:
            return []
    return []


def _coerce_file(value: Any) -> File:
    if isinstance(value, File):
        return value
    if isinstance(value, (str, Path)):
        return File.from_path(value)
    if isinstance(value, (bytes, bytearray)):
        return File.from_bytes(value)
    if isinstance(value, tuple):
        if len(value) == 2:
            filename, data = value
            return File.from_bytes(data, filename=str(filename))
        if len(value) == 3:
            filename, data, content_type = value
            return File.from_bytes(data, filename=str(filename), content_type=str(content_type))
    raise TypeError("files must contain orbyte.File, paths, bytes, or (filename, bytes[, content_type]) tuples")


def _encode_multipart(fields: Mapping[str, Any], files: Sequence[File]) -> Tuple[bytes, str]:
    boundary = f"----OrbytePy{uuid.uuid4().hex}"
    body = bytearray()

    def add(value: Union[str, bytes]) -> None:
        body.extend(value.encode("utf-8") if isinstance(value, str) else value)

    for name, value in fields.items():
        if value is None:
            continue
        add(f"--{boundary}\r\n")
        add(f'Content-Disposition: form-data; name="{str(name).replace(chr(34), "")}"\r\n\r\n')
        add(str(value))
        add("\r\n")
    for file in files:
        safe_name = file.filename.replace('"', "")
        add(f"--{boundary}\r\n")
        add(f'Content-Disposition: form-data; name="files"; filename="{safe_name}"\r\n')
        add(f"Content-Type: {file.content_type}\r\n\r\n")
        add(file.data)
        add("\r\n")
    add(f"--{boundary}--\r\n")
    return bytes(body), f"multipart/form-data; boundary={boundary}"


def _quote(value: Any) -> str:
    return urllib.parse.quote(str(value), safe="")


def _normalise_command_name(value: str) -> str:
    name = str(value or "").strip().lower()
    if not name or len(name) > 32 or any(char not in "abcdefghijklmnopqrstuvwxyz0123456789_-" for char in name):
        raise ValueError("Command names may contain only letters, numbers, hyphens, and underscores")
    return name


async def _maybe_await(value: Any) -> Any:
    if inspect.isawaitable(value):
        return await value
    return value


def _convert_argument(value: str, annotation: Any, parameter: str) -> Any:
    if annotation is inspect.Parameter.empty or annotation is str or annotation is Any:
        return value
    try:
        if annotation is int:
            return int(value)
        if annotation is float:
            return float(value)
        if annotation is bool:
            lowered = value.lower()
            if lowered in {"true", "yes", "y", "1", "on"}:
                return True
            if lowered in {"false", "no", "n", "0", "off"}:
                return False
            raise ValueError
        return annotation(value)
    except Exception as exc:
        expected = getattr(annotation, "__name__", str(annotation))
        raise BadArgument(parameter, value, expected) from exc
