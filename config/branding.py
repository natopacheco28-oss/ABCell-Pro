"""Identidad del programa, independiente de los datos y el logo del taller."""
import os
import sys
from pathlib import Path

APP_NAME = "ABCell Pro"
APP_AUTHOR = "ABCell Profecional"
APP_ID = "ABCell.ABCellPro.Desktop"
ASSET_DIR = Path(__file__).resolve().parent.parent / "ui" / "assets"
ICON_FILENAME = "abcell-pro.ico"


def _carpeta_base_empaquetada() -> str | None:
    """Directorio temporal de PyInstaller (--onefile), si existe."""
    return getattr(sys, "_MEIPASS", None)


def app_icon_candidates() -> list[Path]:
    """Posibles ubicaciones del icono ICO, de más específica a más general.

    En el ejecutable empaquetado el recurso vive dentro de ``sys._MEIPASS``;
    desde el código fuente, junto al módulo. También se revisa la carpeta
    del ejecutable para instalaciones portables manuales.
    """
    candidatos: list[Path] = []
    meipass = _carpeta_base_empaquetada()
    if meipass:
        candidatos.append(Path(meipass) / "ui" / "assets" / ICON_FILENAME)
    candidatos.append(ASSET_DIR / ICON_FILENAME)
    if getattr(sys, "frozen", False):
        candidates_exe = Path(os.path.dirname(os.path.abspath(sys.executable)))
        candidatos.append(candidates_exe / "ui" / "assets" / ICON_FILENAME)
        candidatos.append(candidates_exe / ICON_FILENAME)
    return candidatos


def app_icon_path() -> Path:
    """Ruta del icono ICO, la primera que exista (o la por defecto)."""
    for candidato in app_icon_candidates():
        if candidato.exists():
            return candidato
    return ASSET_DIR / ICON_FILENAME


def app_logo_path() -> Path:
    return ASSET_DIR / "abcell-pro.jpg"
