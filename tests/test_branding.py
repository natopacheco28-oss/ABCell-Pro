import ast
import base64
import io
import unittest
from pathlib import Path
from PIL import Image
from config.assets import ICON_PNG_B64
from config.branding import (
    APP_AUTHOR,
    APP_NAME,
    app_icon_candidates,
    app_icon_path,
    app_logo_path,
)

ROOT = Path(__file__).resolve().parents[1]


class BrandingTests(unittest.TestCase):
    def test_user_logo_and_multiresolution_icon_exist(self):
        self.assertEqual(APP_NAME, "ABCell Pro")
        with Image.open(app_logo_path()) as logo:
            self.assertEqual(logo.size, (1024, 1024))
        with Image.open(app_icon_path()) as icon:
            self.assertEqual(icon.format, "ICO")
            self.assertTrue({(16, 16), (32, 32), (48, 48), (256, 256)} <= icon.ico.sizes())

    def test_icon_path_resolution_candidates(self):
        # En el código fuente la ruta por defecto del módulo existe.
        candidatos = app_icon_candidates()
        self.assertTrue(candidatos)
        self.assertTrue(app_icon_path().exists())
        self.assertTrue(any(c.name == "abcell-pro.ico" for c in candidatos))

    def test_embedded_icon_fallback_es_png_valido(self):
        # El PNG embebido garantiza la marca en la barra de tareas aunque el
        # ICO no esté accesible en el empaquetado.
        datos = base64.b64decode(ICON_PNG_B64)
        with Image.open(io.BytesIO(datos)) as icono:
            self.assertEqual(icono.format, "PNG")
            self.assertEqual(icono.size, (256, 256))

    def test_windows_metadata_has_correct_product_and_filename(self):
        metadata = (ROOT / "config/windows_version_info.txt").read_text(encoding="utf-8")
        ast.parse(metadata)
        self.assertIn("StringStruct('ProductName', 'ABCell Pro')", metadata)
        self.assertIn("StringStruct('OriginalFilename', 'ABCell Pro.exe')", metadata)
        self.assertEqual(APP_AUTHOR, "ABCell Profecional")
        self.assertIn(f"StringStruct('CompanyName', '{APP_AUTHOR}')", metadata)
        self.assertIn(f"StringStruct('LegalCopyright', '© 2026 {APP_AUTHOR}')", metadata)

    def test_both_build_methods_use_same_icon_name_and_metadata(self):
        workflow = (ROOT / ".github/workflows/build.yml").read_text(encoding="utf-8")
        local = (ROOT / "tools/build_windows.ps1").read_text(encoding="utf-8")
        for text in (workflow, local):
            self.assertIn('"ABCell Pro"', text)
            self.assertIn('abcell-pro.ico', text)
            self.assertIn('windows_version_info.txt', text)
            self.assertNotIn('ABCell_Gestion_Taller.exe', text)


if __name__ == "__main__":
    unittest.main()
