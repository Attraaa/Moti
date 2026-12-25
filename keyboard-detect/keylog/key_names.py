"""Key names as data/perfect_map.json spells them."""

from __future__ import annotations

from typing import Optional


CODE_NAMES = {
    "Backquote": "~",
    "Minus": "-",
    "Equal": "=",
    "Backslash": "\\",
    "BracketLeft": "[",
    "BracketRight": "]",
    "Semicolon": ";",
    "Quote": "'",
    "Comma": ",",
    "Period": ".",
    "Slash": "/",
    "Space": "Spacebar",
    "Backspace": "Backspace",
    "Tab": "Tab",
    "Enter": "Enter",
    "CapsLock": "CapsLock",
    "ShiftLeft": "L-Shift",
    "ShiftRight": "R-Shift",
    "ControlLeft": "L-Ctrl",
    "ControlRight": "R-Ctrl",
    "AltLeft": "L-Alt",
    "AltRight": "R-Alt",
    "MetaLeft": "L-Win",
    "MetaRight": "R-Win",
    "ContextMenu": "Menu",
}


def normalize_key_name(key: str, code: Optional[str] = None, location: Optional[int] = None) -> str:
    """Name a key by its physical code when there is one, so Korean and English input agree."""

    if code:
        if code in CODE_NAMES:
            return CODE_NAMES[code]
        if len(code) == 4 and code.startswith("Key") and code[3].isalpha():
            return code[3].upper()
        if len(code) == 6 and code.startswith("Digit") and code[5].isdigit():
            return code[5]

    return key.upper() if len(key) == 1 and key.isalpha() else key
