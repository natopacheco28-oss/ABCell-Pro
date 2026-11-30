"""Inicio de sesión LOCAL (sin internet) de ABCell Pro.

Ventana previa a la interfaz: verifica las credenciales de ESTA PC (del
negocio, o del desarrollador si el software se movió / recién se entrega).
La licencia está vinculada al hardware (HWID), calculado del equipo sin
conexión a internet.
"""
from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtGui import QIcon, QPixmap
from PySide6.QtWidgets import (
    QDialog,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from config.branding import APP_NAME, app_logo_path
from core.licensing import LicensingService, hwid_short

from ui.icons import cargar_icono_app


def _logo_pixmap(tamano: int = 120) -> QPixmap:
    """Logo de marca para el diálogo, con respaldo al icono embebido."""
    pm = QPixmap(str(app_logo_path()))
    if pm.isNull():
        pm = cargar_icono_app().pixmap(tamano, tamano)
    if not pm.isNull() and pm.width() != pm.height():
        pm = pm.scaled(
            tamano, tamano,
            Qt.AspectRatioMode.KeepAspectRatio,
            Qt.TransformationMode.SmoothTransformation)
    return pm


class LoginDialog(QDialog):
    """Ventana de acceso protegido por HWID (sin internet)."""

    def __init__(self, licensing: LicensingService, parent: QWidget | None = None):
        super().__init__(parent)
        self.licensing = licensing
        self.setWindowTitle(f"{APP_NAME} — Inicio de sesión")
        self.setModal(True)
        self.setFixedSize(420, 500)
        self._build_ui()

    # ------------------------------------------------------------------

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(34, 30, 34, 26)
        root.setSpacing(10)

        logo = QLabel()
        logo.setAlignment(Qt.AlignmentFlag.AlignCenter)
        pm = _logo_pixmap(120)
        if not pm.isNull():
            logo.setPixmap(pm)
        root.addWidget(logo)

        titulo = QLabel(APP_NAME)
        titulo.setObjectName("Title")
        titulo.setAlignment(Qt.AlignmentFlag.AlignCenter)
        root.addWidget(titulo)

        subtitulo = QLabel("Sistema de gestión de taller · PC principal")
        subtitulo.setObjectName("CardSub")
        subtitulo.setAlignment(Qt.AlignmentFlag.AlignCenter)
        root.addWidget(subtitulo)

        root.addSpacing(6)

        self._usuario = QLineEdit()
        self._usuario.setPlaceholderText("Usuario de esta PC")
        self._usuario.setClearButtonEnabled(True)
        self._usuario.returnPressed.connect(self.try_login)
        root.addWidget(self._campo("Usuario", self._usuario))

        self._clave = QLineEdit()
        self._clave.setPlaceholderText("••••••")
        self._clave.setEchoMode(QLineEdit.EchoMode.Password)
        self._clave.setClearButtonEnabled(True)
        self._clave.returnPressed.connect(self.try_login)
        root.addWidget(self._campo("Clave", self._clave))

        self._error = QLabel("")
        self._error.setObjectName("LoginError")
        self._error.setWordWrap(True)
        self._error.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._error.setVisible(False)
        root.addWidget(self._error)

        self._entrar = QPushButton("Entrar")
        self._entrar.setObjectName("PrimaryBtn")
        self._entrar.setCursor(Qt.CursorShape.PointingHandCursor)
        self._entrar.setMinimumHeight(38)
        self._entrar.clicked.connect(self.try_login)
        root.addWidget(self._entrar)

        pie = QLabel(
            f"Licencia local vinculada a esta PC · HWID {hwid_short()}")
        pie.setObjectName("CardSub")
        pie.setAlignment(Qt.AlignmentFlag.AlignCenter)
        root.addWidget(pie)

        root.addStretch(1)

    def _campo(self, etiqueta: str, campo: QLineEdit) -> QWidget:
        contenedor = QWidget()
        lay = QVBoxLayout(contenedor)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(4)
        lay.addWidget(self._etiqueta(etiqueta))
        lay.addWidget(campo)
        return contenedor

    @staticmethod
    def _etiqueta(texto: str) -> QLabel:
        label = QLabel(texto)
        label.setObjectName("CardSub")
        return label

    # ------------------------------------------------------------------

    def try_login(self) -> bool:
        """Verifica la credencial contra la licencia de esta PC."""
        resultado = self.licensing.verify_login(
            self._usuario.text(), self._clave.text())
        if resultado.get("ok"):
            self._error.setVisible(False)
            self.accept()
            return True
        self.set_error(resultado.get("message") or "Acceso denegado.")
        self._clave.selectAll()
        self._clave.setFocus()
        return False

    def set_error(self, mensaje: str) -> None:
        self._error.setText(mensaje)
        self._error.setVisible(bool(mensaje))

    def icono_app(self) -> QIcon:
        return cargar_icono_app()
