
const { createApp } = Vue;

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
    getFirestore,
    collection,
    addDoc,
    deleteDoc,
    doc,
    updateDoc,
    getDocs,
    query,
    where,
    onSnapshot,
    serverTimestamp,
    writeBatch
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import {
    getAuth,
    signInAnonymously
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyAi-X3uZ-vUoTbu8RYsREXGmP2gChQHvQE",
    authDomain: "sistema-de-turnos-ebab5.firebaseapp.com",
    projectId: "sistema-de-turnos-ebab5",
    storageBucket: "sistema-de-turnos-ebab5.firebasestorage.app",
    messagingSenderId: "352673383346",
    appId: "1:352673383346:web:322cfffe75bc023c011aab",
    measurementId: "G-6QVNY3QLVF"
};

const appFirebase = initializeApp(firebaseConfig);
const db = getFirestore(appFirebase);
const auth = getAuth(appFirebase);

createApp({
    data() {
        return {
            alumnos: [],
            asistencias: [],
            nombre: "",
            grupo: "",
            alumnoSeleccionado: "",
            mensaje: "",
            estadoSincronizacion: "Conectando con Firebase...",
            errorSincronizacion: false,
            scanner: null,
            iniciandoEscaner: false,
            unsubscribeAlumnos: null,
            unsubscribeAsistencias: null
        };
    },

    async mounted() {
        await this.conectarFirebase();
    },

    beforeUnmount() {
        if (this.unsubscribeAlumnos) {
            this.unsubscribeAlumnos();
        }

        if (this.unsubscribeAsistencias) {
            this.unsubscribeAsistencias();
        }

        this.detenerEscaner();
    },

    methods: {
        async conectarFirebase() {
            try {
                await signInAnonymously(auth);

                this.unsubscribeAlumnos = onSnapshot(
                    collection(db, "alumnos"),
                    snapshot => {
                        this.alumnos = snapshot.docs.map(documento => ({
                            id: documento.id,
                            ...documento.data()
                        }));

                        this.alumnos.sort((a, b) =>
                            a.nombre.localeCompare(b.nombre)
                        );

                        this.estadoSincronizacion = "Información sincronizada con Firebase";
                        this.errorSincronizacion = false;
                    },
                    error => {
                        console.error("Error al cargar alumnos:", error);
                        this.estadoSincronizacion = "Error al sincronizar alumnos";
                        this.errorSincronizacion = true;
                    }
                );

                this.unsubscribeAsistencias = onSnapshot(
                    collection(db, "asistencias"),
                    snapshot => {
                        this.asistencias = snapshot.docs.map(documento => ({
                            id: documento.id,
                            ...documento.data(),
                            atendido: documento.data().atendido === true
                        }));

                        this.asistencias.sort((a, b) =>
                            `${b.fecha || ""} ${b.hora || ""}`.localeCompare(
                                `${a.fecha || ""} ${a.hora || ""}`
                            )
                        );

                        this.estadoSincronizacion = "Información sincronizada con Firebase";
                        this.errorSincronizacion = false;
                    },
                    error => {
                        console.error("Error al cargar asistencias:", error);
                        this.estadoSincronizacion = "Error al sincronizar asistencias";
                        this.errorSincronizacion = true;
                    }
                );

            } catch (error) {
                console.error("Error de conexión con Firebase:", error);
                this.estadoSincronizacion = "No se pudo conectar con Firebase";
                this.errorSincronizacion = true;
                this.mensaje = "Revisa la configuración de Firebase Authentication.";
            }
        },

        async registrarAlumno() {
            const nombre = this.nombre.trim();
            const grupo = this.grupo.trim();

            if (!nombre || !grupo) {
                this.mensaje = "Escribe el nombre y el grupo del alumno.";
                return;
            }

            const existe = this.alumnos.some(alumno =>
                alumno.nombre.toLowerCase() === nombre.toLowerCase() &&
                String(alumno.grupo).toLowerCase() === grupo.toLowerCase()
            );

            if (existe) {
                this.mensaje = "Este alumno ya está registrado en ese grupo.";
                return;
            }

            try {
                this.estadoSincronizacion = "Guardando alumno...";

                await addDoc(collection(db, "alumnos"), {
                    nombre,
                    grupo,
                    creadoEn: serverTimestamp()
                });

                this.nombre = "";
                this.grupo = "";
                this.mensaje = "Alumno registrado correctamente.";
                this.estadoSincronizacion = "Información sincronizada con Firebase";

            } catch (error) {
                console.error(error);
                this.mensaje = "No se pudo registrar el alumno.";
                this.estadoSincronizacion = "Error al guardar";
            }
        },

        async eliminarAlumno(id) {
            if (!confirm("¿Deseas eliminar este alumno?")) {
                return;
            }

            try {
                const consulta = query(
                    collection(db, "asistencias"),
                    where("alumnoId", "==", String(id))
                );

                const resultados = await getDocs(consulta);
                const lote = writeBatch(db);

                resultados.forEach(documento => {
                    lote.delete(documento.ref);
                });

                lote.delete(doc(db, "alumnos", String(id)));

                await lote.commit();

                if (String(this.alumnoSeleccionado) === String(id)) {
                    this.alumnoSeleccionado = "";
                    this.generarQR();
                }

                this.mensaje = "Alumno eliminado correctamente.";

            } catch (error) {
                console.error(error);
                this.mensaje = "No se pudo eliminar el alumno.";
            }
        },

        generarQR() {
            const contenedor = document.getElementById("codigoQR");

            if (!contenedor) return;

            contenedor.innerHTML = "";

            if (!this.alumnoSeleccionado) {
                return;
            }

            if (typeof QRCode === "undefined") {
                this.mensaje = "No se pudo cargar la librería QR.";
                return;
            }

            new QRCode(contenedor, {
                text: String(this.alumnoSeleccionado),
                width: 180,
                height: 180,
                correctLevel: QRCode.CorrectLevel.H
            });
        },

        generarQRPagina() {
            const contenedor = document.getElementById("qrPagina");

            if (!contenedor) return;

            contenedor.innerHTML = "";

            if (typeof QRCode === "undefined") {
                this.mensaje = "No se pudo cargar la librería QR.";
                return;
            }

            const direccion = window.location.href.split("#")[0];

            new QRCode(contenedor, {
                text: direccion,
                width: 220,
                height: 220,
                correctLevel: QRCode.CorrectLevel.H
            });

            this.mensaje = "Código QR de acceso generado correctamente.";
        },

        obtenerFechaHora() {
            const ahora = new Date();

            const fecha = [
                ahora.getFullYear(),
                String(ahora.getMonth() + 1).padStart(2, "0"),
                String(ahora.getDate()).padStart(2, "0")
            ].join("-");

            const hora = [
                String(ahora.getHours()).padStart(2, "0"),
                String(ahora.getMinutes()).padStart(2, "0"),
                String(ahora.getSeconds()).padStart(2, "0")
            ].join(":");

            return { fecha, hora };
        },

        async registrarAsistencia(codigo) {
            try {
                const alumnoId = String(codigo).trim();

                const alumno = this.alumnos.find(
                    elemento => String(elemento.id) === alumnoId
                );

                if (!alumno) {
                    this.mensaje = "El código QR no corresponde a un alumno registrado.";
                    return;
                }

                const { fecha, hora } = this.obtenerFechaHora();

                const consulta = query(
                    collection(db, "asistencias"),
                    where("alumnoId", "==", alumnoId),
                    where("fecha", "==", fecha)
                );

                const existentes = await getDocs(consulta);

                if (!existentes.empty) {
                    this.mensaje = `${alumno.nombre} ya tiene asistencia registrada hoy.`;
                    return;
                }

                await addDoc(collection(db, "asistencias"), {
                    alumnoId,
                    nombre: alumno.nombre,
                    grupo: alumno.grupo,
                    fecha,
                    hora,
                    atendido: false,
                    creadoEn: serverTimestamp()
                });

                this.mensaje = `Asistencia registrada: ${alumno.nombre}.`;

            } catch (error) {
                console.error(error);
                this.mensaje = "No se pudo registrar la asistencia.";
            }
        },

        async marcarAtendido(id) {
            const asistencia = this.asistencias.find(
                elemento => elemento.id === id
            );

            if (!asistencia || asistencia.atendido) {
                return;
            }

            try {
                await updateDoc(doc(db, "asistencias", id), {
                    atendido: true
                });

                this.mensaje = `${asistencia.nombre} ya fue atendido correctamente.`;

            } catch (error) {
                console.error(error);
                this.mensaje = "No se pudo actualizar la asistencia.";
            }
        },

        async iniciarEscaner() {
            if (this.scanner || this.iniciandoEscaner) {
                return;
            }

            if (!window.isSecureContext) {
                this.mensaje = "La cámara necesita HTTPS o localhost.";
                return;
            }

            if (typeof Html5Qrcode === "undefined") {
                this.mensaje = "No se pudo cargar la librería para escanear QR.";
                return;
            }

            this.iniciandoEscaner = true;

            try {
                const scanner = new Html5Qrcode("reader");
                this.scanner = scanner;

                await scanner.start(
                    { facingMode: "environment" },
                    {
                        fps: 10,
                        qrbox: 250
                    },
                    async codigo => {
                        if (this.scanner !== scanner) return;

                        await this.detenerEscaner();
                        await this.registrarAsistencia(codigo);
                    },
                    () => {}
                );

                this.mensaje = "Cámara activada. Escanea el código QR del alumno.";

            } catch (error) {
                console.error("Error al iniciar el escáner:", error);

                if (this.scanner) {
                    try {
                        await this.scanner.clear();
                    } catch {}
                }

                this.scanner = null;
                this.mensaje = "No se pudo iniciar la cámara. Verifica los permisos.";

            } finally {
                this.iniciandoEscaner = false;
            }
        },

        async detenerEscaner() {
            if (!this.scanner) {
                return;
            }

            const scanner = this.scanner;
            this.scanner = null;

            try {
                if (scanner.isScanning) {
                    await scanner.stop();
                }

                await scanner.clear();
                this.mensaje = "Cámara detenida.";

            } catch (error) {
                console.error("Error al detener el escáner:", error);
            }
        }
    }
}).mount("#app");
