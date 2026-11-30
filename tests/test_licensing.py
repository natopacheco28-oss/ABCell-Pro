import base64
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core.licensing import (
    MASTER_HASH,
    MASTER_USER,
    LicenseStore,
    LicensingService,
    current_hwid,
    hash_password,
    hwid_short,
    verify_password,
)


def _service(tmp: Path, hwid: str = "hwid-pc-A") -> LicensingService:
    return LicensingService(LicenseStore(str(tmp / "license.json")), hwid=hwid)


class PasswordHashTests(unittest.TestCase):
    def test_roundtrip_y_contra_incorrecta(self):
        encoded = hash_password("secreto123")
        self.assertNotIn("secreto123", encoded)
        self.assertTrue(verify_password("secreto123", encoded))
        self.assertFalse(verify_password("otra-clave", encoded))

    def test_hash_embebido_del_maestro(self):
        self.assertTrue(verify_password("1208", MASTER_HASH))
        self.assertFalse(verify_password("1209", MASTER_HASH))
        self.assertFalse(verify_password("", MASTER_HASH))

    def test_hash_inválido_no_lanza(self):
        self.assertFalse(verify_password("x", "mal-formato"))
        self.assertFalse(verify_password("x", "pbkdf2_sha256$nope$$"))


class HwidTests(unittest.TestCase):
    def test_hwid_es_estable_y_depende_del_hardware(self):
        with mock.patch("core.licensing._base_identificador",
                        return_value="guid-fijo"), \
             mock.patch("core.licensing.uuid.getnode", return_value=42):
            primero = current_hwid()
            segundo = current_hwid()
        self.assertEqual(primero, segundo)
        self.assertEqual(len(primero), 64)  # SHA-256 hex

    def test_hwid_cambia_si_cambia_el_equipo(self):
        with mock.patch("core.licensing._base_identificador",
                        return_value="guid-A"), \
             mock.patch("core.licensing.uuid.getnode", return_value=1):
            a = current_hwid()
        with mock.patch("core.licensing._base_identificador",
                        return_value="guid-B"), \
             mock.patch("core.licensing.uuid.getnode", return_value=1):
            b = current_hwid()
        self.assertNotEqual(a, b)

    def test_hwid_short_es_hex_corto(self):
        corto = hwid_short()
        self.assertEqual(len(corto), 8)
        int(corto, 16)  # no lanza si es hex


class LicenseStoreTests(unittest.TestCase):
    def test_reset_to_master_y_set_business(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = LicenseStore(str(Path(tmp) / "license.json"))
            store.load()
            store.reset_to_master("hwid-1")
            self.assertTrue(store.is_valid_for("hwid-1"))
            self.assertFalse(store.is_valid_for("hwid-2"))
            self.assertEqual(store.username(), MASTER_USER)
            self.assertTrue(store.is_master_license())
            self.assertTrue(verify_password("1208", store.pass_hash()))

            store.set_business("taller", hash_password("clave-negocio"))
            self.assertFalse(store.is_master_license())
            self.assertEqual(store.username(), "taller")
            self.assertTrue(store.is_valid_for("hwid-1"))

    def test_almacenamiento_persistente(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = str(Path(tmp) / "license.json")
            store = LicenseStore(ruta)
            store.load()
            store.reset_to_master("hwid-x")
            store.set_business("negocio", hash_password("pwd"))
            store2 = LicenseStore(ruta)
            store2.load()
            self.assertEqual(store2.username(), "negocio")
            self.assertTrue(store2.is_valid_for("hwid-x"))


class LicensingServiceTests(unittest.TestCase):
    def test_primer_arranque_usa_credenciales_maestras(self):
        with tempfile.TemporaryDirectory() as tmp:
            servicio = _service(Path(tmp), "hwid-pc-A")
            estado = servicio.ensure()
            self.assertEqual(estado["username"], MASTER_USER)
            self.assertTrue(estado["is_master"])
            self.assertTrue(servicio.verify_login("nato", "1208")["ok"])
            self.assertTrue(servicio.session_is_master)

    def test_credenciales_del_negocio_solo_en_pc_vinculada(self):
        with tempfile.TemporaryDirectory() as tmp:
            servicio = _service(Path(tmp), "hwid-pc-A")
            servicio.verify_login("nato", "1208")
            resultado = servicio.set_business_credentials(
                "martina", "clave1234", "clave1234")
            self.assertTrue(resultado["ok"])
            servicio.close_session()

            # En la PC registrada, las credenciales del negocio funcionan.
            self.assertTrue(servicio.verify_login("martina", "clave1234")["ok"])
            self.assertFalse(servicio.session_is_master)

            # El maestro puede entrar siempre, en cualquier PC.
            self.assertTrue(servicio.verify_login("nato", "1208")["ok"])

    def test_movimiento_a_otra_pc_revierte_a_maestro(self):
        with tempfile.TemporaryDirectory() as tmp:
            servicio = _service(Path(tmp), "hwid-pc-A")
            servicio.verify_login("nato", "1208")
            servicio.set_business_credentials("martina", "clave1234", "clave1234")

            # Simular que el software se copió a otra PC (HWID distinto).
            servicio_otra_pc = LicensingService(
                servicio.store, hwid="hwid-pc-B")
            estado = servicio_otra_pc.ensure()

            self.assertEqual(estado["username"], MASTER_USER)
            self.assertTrue(estado["is_master"])
            # Las credenciales del negocio anteriores ya no sirven.
            self.assertFalse(
                servicio_otra_pc.verify_login("martina", "clave1234")["ok"])
            # Pero el maestro sí puede entrar para autorizar la nueva PC.
            self.assertTrue(
                servicio_otra_pc.verify_login("nato", "1208")["ok"])

    def test_login_incorrecto_no_abre_sesion(self):
        with tempfile.TemporaryDirectory() as tmp:
            servicio = _service(Path(tmp), "hwid-pc-A")
            self.assertFalse(servicio.verify_login("nato", "0000")["ok"])
            self.assertFalse(servicio.session_user)
            self.assertFalse(servicio.session_is_master)

    def test_set_business_requiere_sesion_maestra(self):
        with tempfile.TemporaryDirectory() as tmp:
            servicio = _service(Path(tmp), "hwid-pc-A")
            # Sin sesión maestra: se rechaza.
            resultado = servicio.set_business_credentials(
                "martina", "clave1234", "clave1234")
            self.assertFalse(resultado["ok"])
            self.assertIn("maestro", resultado["message"])

            # Con sesión de negocio (no maestra): también se rechaza.
            servicio.verify_login("nato", "1208")
            servicio.set_business_credentials("martina", "clave1234", "clave1234")
            servicio.close_session()
            servicio.verify_login("martina", "clave1234")
            resultado = servicio.set_business_credentials(
                "otro", "clave1234", "clave1234")
            self.assertFalse(resultado["ok"])

    def test_validacion_de_credenciales_nuevas(self):
        with tempfile.TemporaryDirectory() as tmp:
            servicio = _service(Path(tmp), "hwid-pc-A")
            servicio.verify_login("nato", "1208")
            self.assertFalse(
                servicio.set_business_credentials("ab", "clave1234", "clave1234")["ok"])
            self.assertFalse(
                servicio.set_business_credentials("usuario", "123", "123")["ok"])
            self.assertFalse(
                servicio.set_business_credentials("usuario", "abcd", "abce")["ok"])

    def test_autologin_diagnostico(self):
        with tempfile.TemporaryDirectory() as tmp:
            servicio = _service(Path(tmp), "hwid-pc-A")
            with mock.patch.dict(os.environ, {"ABCELL_AUTOLOGIN": "1"}):
                resultado = servicio.verify_login("", "")
            self.assertTrue(resultado["ok"])
            self.assertEqual(servicio.session_user, MASTER_USER)


if __name__ == "__main__":
    unittest.main()
