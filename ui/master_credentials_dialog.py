"""Ventana OCULTA Ctrl+M — credenciales del negocio (desarrollador).

Fija el usuario/clave que usará el NEGOCIO en ESTA PC (licencia vinculada
al hardware). Solo se abre con la sesión del usuario maestro (nato); sin
ella no se muestra. No tiene botón ni menú visible en la configuración.
"""
from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QDialog,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from config.branding import APP_NAME
from core.licensing import LicensingService, hwid_short


class MasterCredentialsDialog(QDialog):
    """Definir/cambiar el usuario y clave del negocio en ESTA PC."""

    def __init__(self, licensing: LicensingService, parent: QWidget | None = None):
        super().__init__(parent)
        self.licensing = licensing
        self.setWindowTitle(f"{APP_NAME} — Credenciales del negocio")
        self.setModal(True)
        self.setFixedSize(460, 470)
        self._build_ui()

    # ------------------------------------------------------------------

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(26, 24, 26, 22)
        root.setSpacing(10)

        titulo = QLabel("Credenciales del negocio (desarrollador)")
        titulo.setObjectName("Title")
        root.addWidget(titulo)

        ayuda = QLabel(
            f"Define el usuario y clave con los que el cliente abrirá el "
            f"software en ESTA PC, vinculados al HWID {hwid_short()}. Si el "
            f"programa se copia a otra PC, estas credenciales se descartan "
            f"y regresan las del desarrollador (nato).")
        ayuda.setObjectName("CardSub")
        ayuda.setWordWrap(True)
        root.addWidget(ayuda)

        self._usuario = QLineEdit()
        self._usuario.setPlaceholderText("Usuario del negocio (mínimo 3 caracteres)")
        self._usuario.setClearButtonEnabled(True)
        root.addWidget(self._campo("Usuario del negocio", self._usuario))

        self._clave = QLineEdit()
        self._clave.setPlaceholderText("Clave (mínimo 4 caracteres)")
        self._clave.setEchoMode(QLineEdit.EchoMode.Password)
        self._clave.setClearButtonEnabled(True)
        root.addWidget(self._campo("Clave", self._clave))

        self._confirmar = QLineEdit()
        self._confirmar.setPlaceholderText("Repita la clave")
        self._confirmar.setEchoMode(QLineEdit.EchoMode.Password)
        self._confirmar.setClearButtonEnabled(True)
        root.addWidget(self._campo("Confirmar clave", self._confirmar))

        self._ok = QLabel("")
        self._ok.setObjectName("McOk")
        self._ok.setWordWrap(True)
        self._ok.setVisible(False)
        root.addWidget(self._ok)

        self._error = QLabel("")
        self._error.setObjectName("McError")
        self._error.setWordWrap(True)
        self._error.setVisible(False)
        root.addWidget(self._error)

        fila = QHBoxLayout()
        fila.addStretch(1)
        btn_cerrar = QPushButton("Cerrar")
        btn_guardar = QPushButton("Guardar credenciales")
        btn_guardar.setObjectName("PrimaryBtn")
        btn_guardar.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_guardar.clicked.connect(self.guardar)
        btn_cerrar.clicked.connect(self.reject)
        fila.addWidget(btn_cerrar)
        fila.addWidget(btn_guardar)
        root.addLayout(fila)

    def _campo(self, etiqueta: str, campo: QLineEdit) -> QWidget:
        contenedor = QWidget()
        lay = QVBoxLayout(contenedor)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(4)
        label = QLabel(etiqueta)
        label.setObjectName("CardSub")
        lay.addWidget(label)
        lay.addWidget(campo)
        return contenedor

    # ------------------------------------------------------------------

    def guardar(self) -> bool:
        resultado = self.licensing.set_business_credentials(
            self._usuario.text(), self._clave.text(), self._confirmar.text())
        if resultado.get("ok"):
            self._error.setVisible(False)
            self._ok.setText(resultado.get("message") or "Guardado.")
            self._ok.setVisible(True)
            self._usuario.clear()
            self._clave.clear()
            self._confirmar.clear()
            return True
        self._ok.setVisible(False)
        self._error.setText(resultado.get("message") or "No se pudo guardar.")
        self._error.setVisible(True)
        return False
