// ======================================
// CONSULTA DE SOCIOS E HISTORIAL DE PAGOS
// ======================================

const formulario = document.getElementById("formulario-consulta");
const botonLimpiar = document.getElementById("btn-limpiar");
const botonBuscar = document.getElementById("btn-buscar");
const infoClubDiv = document.getElementById("info-club-consulta");
const mensaje = document.getElementById("mensaje-consulta");
const historialTbody = document.getElementById("historial-pagos");
const totalAbonadoEl = document.getElementById("total-abonado");

let perfilActual = null;
let organizacionIdActiva = null;
let idsInscripcionesActuales = [];

async function iniciarConsultas() {
    try {
        const { data, error } = await supabaseClient.auth.getSession();

        if (error || !data.session) {
            window.location.href = "index.html";
            return;
        }

        const perfilGuardado = sessionStorage.getItem("perfilUsuario");
        if (!perfilGuardado) {
            window.location.href = "menu.html";
            return;
        }

        perfilActual = JSON.parse(perfilGuardado);

        if (perfilActual.rol === "ADMIN") {
            organizacionIdActiva = sessionStorage.getItem("organizacionActivaId") || "TODOS";
            if (infoClubDiv) {
                if (organizacionIdActiva === "TODOS") {
                    infoClubDiv.innerHTML = `<label>Vista Administrador: Todos los clubes</label>`;
                } else {
                    const { data: org } = await supabaseClient
                        .from("organizaciones")
                        .select("nombre")
                        .eq("id", organizacionIdActiva)
                        .maybeSingle();
                    infoClubDiv.innerHTML = `<label>Club: ${org?.nombre || "Seleccionado"}</label>`;
                }
            }
        } else {
            organizacionIdActiva = perfilActual.organizacion_id;
            if (!organizacionIdActiva) {
                alert("Tu usuario no tiene un club asignado.");
                window.location.href = "menu.html";
                return;
            }
            const { data: org } = await supabaseClient
                .from("organizaciones")
                .select("nombre")
                .eq("id", organizacionIdActiva)
                .maybeSingle();

            if (infoClubDiv) {
                infoClubDiv.innerHTML = `<label>Club: ${org?.nombre || "Institución"}</label>`;
            }
        }
    } catch (err) {
        console.error("Error al iniciar consultas:", err);
        window.location.href = "menu.html";
    }
}

iniciarConsultas();

async function cargarHistorialPagos(idsInscripciones) {
    if (!idsInscripciones || idsInscripciones.length === 0) {
        renderizarPagos([]);
        return;
    }

    const { data: pagos, error: errorPagos } = await supabaseClient
        .from("pagos")
        .select("id, organizacion_id, socio_equipo_id, fecha_pago, concepto, periodo, importe, forma_pago, estado")
        .in("socio_equipo_id", idsInscripciones)
        .order("fecha_pago", { ascending: false })
        .order("id", { ascending: false });

    if (errorPagos) {
        throw new Error("Error al cargar historial de pagos: " + errorPagos.message);
    }

    renderizarPagos(pagos || []);
}
if (formulario) {
    formulario.addEventListener("submit", async function (e) {
        e.preventDefault();

        const dni = document.getElementById("dni-consulta").value.trim();
        const textoNombre = document.getElementById("nombre-consulta").value.trim();

        if (dni === "" && textoNombre === "") {
            mostrarMensaje("Ingrese un DNI o un apellido/nombre para buscar.", "red");
            return;
        }

        botonBuscar.disabled = true;
        mostrarMensaje("Buscando socio...", "#15365d");

        try {
            let query = supabaseClient
                .from("socios")
                .select(`
                    id,
                    organizacion_id,
                    dni,
                    apellido,
                    nombre,
                    fecha_nacimiento,
                    telefono,
                    email,
                    tutores ( apellido, nombre ),
                    socio_equipos (
                        id,
                        estado,
                        equipos ( nombre, categoria )
                    )
                `);

            if (organizacionIdActiva && organizacionIdActiva !== "TODOS") {
                query = query.eq("organizacion_id", organizacionIdActiva);
            }

            if (dni !== "") {
                query = query.eq("dni", dni);
            } else {
                query = query.or(`apellido.ilike.%${textoNombre}%,nombre.ilike.%${textoNombre}%`);
            }

            const { data: sociosEncontrados, error: errorBusqueda } = await query.limit(5);

            if (errorBusqueda) {
                throw new Error("Error al buscar: " + errorBusqueda.message);
            }

            if (!sociosEncontrados || sociosEncontrados.length === 0) {
                limpiarDatosSocio();
                mostrarMensaje("No se encontró ningún socio con esos datos en este club.", "red");
                return;
            }

            const socio = sociosEncontrados.at(0);

            document.getElementById("dni-consulta").value = socio.dni || "";
            document.getElementById("nombre-consulta").value = `${socio.apellido}, ${socio.nombre}`;
            document.getElementById("fecha-consulta").value = socio.fecha_nacimiento || "";
            document.getElementById("telefono-consulta").value = socio.telefono || "-";
            document.getElementById("email-consulta").value = socio.email || "-";

            if (socio.tutores) {
                const tutNom = socio.tutores.nombre && socio.tutores.nombre !== "-" ? `, ${socio.tutores.nombre}` : "";
                document.getElementById("tutor-consulta").value = `${socio.tutores.apellido || ""}${tutNom}`;
            } else {
                document.getElementById("tutor-consulta").value = "-";
            }

            const inscripciones = socio.socio_equipos || [];
            if (inscripciones.length > 0) {
                const nombresEquipos = inscripciones
                    .map(ins => ins.equipos?.nombre || "")
                    .filter(Boolean)
                    .join(" / ");
                document.getElementById("categoria-consulta").value = nombresEquipos || "-";
            } else {
                document.getElementById("categoria-consulta").value = "Sin categoría";
            }

            sessionStorage.setItem("socioSeleccionado", JSON.stringify({
                id: socio.id,
                dni: socio.dni,
                apellido: socio.apellido,
                nombre: socio.nombre,
                organizacion_id: socio.organizacion_id
            }));

            idsInscripcionesActuales = inscripciones.map(i => i.id);
            await cargarHistorialPagos(idsInscripcionesActuales);

            const avisoMultiples = sociosEncontrados.length > 1
                ? ` (Se encontraron ${sociosEncontrados.length} coincidencias; mostrando la primera. Busca por DNI para exactitud.)`
                : "";

            mostrarMensaje(`Socio encontrado: ${socio.apellido}, ${socio.nombre}${avisoMultiples}`, "green");

        } catch (err) {
            console.error(err);
            mostrarMensaje(err.message, "red");
        } finally {
            botonBuscar.disabled = false;
        }
    });
}
function renderizarPagos(listaPagos) {
    historialTbody.innerHTML = "";

    if (!listaPagos || listaPagos.length === 0) {
        historialTbody.innerHTML = `
            <tr>
                <td colspan="6">No hay pagos registrados para este socio</td>
            </tr>
        `;
        totalAbonadoEl.textContent = "$ 0,00";
        return;
    }

    let sumaTotal = 0;

    listaPagos.forEach(pago => {
        const esAnulado = pago.estado === "Anulado";
        const importeNum = esAnulado ? 0 : (Number(pago.importe) || 0);

        sumaTotal += importeNum;

        const fechaFormateada = pago.fecha_pago
            ? new Date(pago.fecha_pago).toLocaleDateString("es-AR")
            : "-";

        const fila = document.createElement("tr");

        if (esAnulado) {
            fila.style.color = "#b91c1c";
            fila.style.backgroundColor = "#fef2f2";
            fila.style.fontWeight = "600";
        }

        const importeTexto = formatearMoneda(importeNum);

        const celdaAccion = esAnulado
            ? `<span style="font-size: 11px; color: #b91c1c;">Anulado</span>`
            : `<button type="button" class="btn-anular-pago" style="background:#fee2e2; color:#b91c1c; border:1px solid #fca5a5; border-radius:6px; padding:4px 8px; font-size:12px; cursor:pointer; font-weight:600;">Anular</button>`;

        fila.innerHTML = `
            <td>${fechaFormateada}</td>
            <td>${pago.concepto || "-"}</td>
            <td>${pago.periodo || "-"}</td>
            <td>${importeTexto}</td>
            <td>${pago.forma_pago || "-"}</td>
            <td>${celdaAccion}</td>
        `;

        if (!esAnulado) {
            const btnAnular = fila.querySelector(".btn-anular-pago");
            btnAnular.addEventListener("click", () => anularPago(pago));
        }

        historialTbody.appendChild(fila);
    });

    totalAbonadoEl.textContent = formatearMoneda(sumaTotal);
}

async function anularPago(pagoOriginal) {
    const ahora = new Date();
    const fechaPagoObj = new Date(pagoOriginal.fecha_pago);

    const diasTranscurridos = (ahora.getTime() - fechaPagoObj.getTime()) / (1000 * 60 * 60 * 24);

    if (diasTranscurridos > 7) {
        const msgError = "ERROR: Pasaron los 7 días permitidos para anular este pago.";
        mostrarMensaje(msgError, "red");
        alert(msgError);
        return;
    }

    const montoFormateado = formatearMoneda(Number(pagoOriginal.importe) || 0);
    const opcion = prompt(
        `Vas a anular el pago de ${montoFormateado} (${pagoOriginal.concepto}).\n\n` +
        `Escribe el NÚMERO del motivo:\n` +
        `1 - Cambio medio de pago\n` +
        `2 - Mal facturado\n` +
        `3 - Otro`
    );

    if (opcion === null) return;

    let motivoFinal = "";
    let periodoCorto = "";
    const opcionLimpia = opcion.trim();

    if (opcionLimpia === "1") {
        motivoFinal = "Cambio medio de pago";
        periodoCorto = "ANUL: Cambio pago";
    } else if (opcionLimpia === "2") {
        motivoFinal = "Mal facturado";
        periodoCorto = "ANUL: Mal fact.";
    } else if (opcionLimpia === "3") {
        const detalleOtro = prompt("Escribe el motivo de la anulación:");
        if (detalleOtro === null || detalleOtro.trim() === "") {
            alert("Debes escribir un motivo para continuar.");
            return;
        }
        motivoFinal = detalleOtro.trim();
        periodoCorto = ("ANUL: " + motivoFinal).slice(0, 20);
    } else {
        alert("Opción inválida. Debes escribir 1, 2 o 3.");
        return;
    }

    try {
        mostrarMensaje("Anulando pago...", "#15365d");

        const { error } = await supabaseClient
            .from("pagos")
            .update({
                importe: 0.01,
                periodo: periodoCorto,
                estado: "Anulado"
            })
            .eq("id", pagoOriginal.id);

        if (error) {
            throw new Error("Error Supabase: " + error.message);
        }

        await cargarHistorialPagos(idsInscripcionesActuales);
        mostrarMensaje(`Pago anulado ($ 0,00). Motivo: ${motivoFinal}`, "#b91c1c");

    } catch (err) {
        console.error(err);
        mostrarMensaje(err.message, "red");
    }
}

function formatearMoneda(valor) {
    return "$ " + valor.toLocaleString("es-AR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function limpiarDatosSocio() {
    document.getElementById("fecha-consulta").value = "";
    document.getElementById("categoria-consulta").value = "";
    document.getElementById("tutor-consulta").value = "";
    document.getElementById("telefono-consulta").value = "";
    document.getElementById("email-consulta").value = "";
    idsInscripcionesActuales = [];
    sessionStorage.removeItem("socioSeleccionado");
    renderizarPagos([]);
}

function mostrarMensaje(texto, color) {
    mensaje.textContent = texto;
    mensaje.style.color = color;
}

if (botonLimpiar) {
    botonLimpiar.addEventListener("click", function () {
        const inputDni = document.getElementById("dni-consulta");
        const inputNombre = document.getElementById("nombre-consulta");

        if (inputDni) inputDni.value = "";
        if (inputNombre) inputNombre.value = "";

        limpiarDatosSocio();
        mostrarMensaje("", "");

        if (inputDni) inputDni.focus();
    });
}
