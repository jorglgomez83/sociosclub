// ======================================
// REGISTRO DE COBROS POR ORGANIZACIÓN
// ======================================

const formulario = document.getElementById("formulario-cobro");
const infoClubDiv = document.getElementById("info-club-cobro");
const inputDni = document.getElementById("dni");
const inputNombre = document.getElementById("nombre");
const selectCategoria = document.getElementById("categoria");
const inputPeriodo = document.getElementById("periodo");
const inputFecha = document.getElementById("fecha");
const mensaje = document.getElementById("mensaje-cobro");
const btnRegistrar = document.getElementById("btn-registrar-cobro");

let perfilActual = null;
let organizacionIdActiva = null;
let socioActual = null; // Guarda { id, inscripciones: [...] }

// 1. Verificar sesión y configurar fechas por defecto
async function iniciarCobros() {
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
            const orgSeleccionada = sessionStorage.getItem("organizacionActivaId");
            if (!orgSeleccionada || orgSeleccionada === "TODOS") {
                alert("Como Administrador, selecciona un club en el Menú Principal antes de registrar cobros.");
                window.location.href = "menu.html";
                return;
            }
            organizacionIdActiva = orgSeleccionada;
        } else {
            organizacionIdActiva = perfilActual.organizacion_id;
        }

        if (!organizacionIdActiva) {
            alert("Tu usuario no tiene un club asignado.");
            window.location.href = "menu.html";
            return;
        }

        // Mostrar nombre del club
        const { data: org } = await supabaseClient
            .from("organizaciones")
            .select("nombre")
            .eq("id", organizacionIdActiva)
            .maybeSingle();

        if (infoClubDiv) {
            infoClubDiv.innerHTML = `<label>Club: ${org?.nombre || "Institución"}</label>`;
        }

        // Poner fecha de hoy y período actual por defecto
        const hoy = new Date();
        if (inputFecha) {
            inputFecha.value = hoy.toISOString().split("T")[0];
        }
        if (inputPeriodo) {
            inputPeriodo.value = hoy.toISOString().slice(0, 7);
        }

        // Si venimos desde Consultas con un socio seleccionado, precargarlo
        const socioPrecargado = sessionStorage.getItem("socioSeleccionado");
        if (socioPrecargado) {
            const parsed = JSON.parse(socioPrecargado);
            if (parsed.organizacion_id === organizacionIdActiva && parsed.dni) {
                inputDni.value = parsed.dni;
                await buscarSocioPorDni(parsed.dni);
            }
        }

    } catch (err) {
        console.error("Error al iniciar cobros:", err);
        window.location.href = "menu.html";
    }
}

iniciarCobros();

// 2. Buscar socio automáticamente al escribir 7 u 8 números de DNI
if (inputDni) {
    inputDni.addEventListener("input", async function () {
        const dniLimpio = inputDni.value.replace(/\D/g, "");
        inputDni.value = dniLimpio;

        if (dniLimpio.length >= 7) {
            await buscarSocioPorDni(dniLimpio);
        } else {
            socioActual = null;
            inputNombre.value = "";
            mensaje.textContent = "";
        }
    });
}

async function buscarSocioPorDni(dni) {
    mostrarMensaje("Buscando socio...", "#15365d");

    const { data: socio, error } = await supabaseClient
        .from("socios")
        .select(`
            id,
            apellido,
            nombre,
            dni,
            socio_equipos (
                id,
                estado,
                equipos ( id, nombre )
            )
        `)
        .eq("organizacion_id", organizacionIdActiva)
        .eq("dni", dni)
        .maybeSingle();

    if (error || !socio) {
        socioActual = null;
        inputNombre.value = "";
        mostrarMensaje("No se encontró ningún socio con ese DNI en este club.", "red");
        return;
    }

    socioActual = socio;
    inputNombre.value = `${socio.apellido}, ${socio.nombre}`;

    // Seleccionar automáticamente su categoría si tiene inscripción activa
    const inscripciones = socio.socio_equipos || [];
    if (inscripciones.length > 0 && inscripciones[0].equipos?.nombre) {
        selectCategoria.value = inscripciones[0].equipos.nombre;
    }

    mostrarMensaje(`Socio verificado: ${socio.apellido}, ${socio.nombre}`, "green");
}

// 3. Registrar cobro en Supabase
if (formulario) {
    formulario.addEventListener("submit", async function (e) {
        e.preventDefault();

        const dni = inputDni.value.trim();
        const categoriaElegida = selectCategoria.value;
        const concepto = document.getElementById("cuota").value;
        const periodo = inputPeriodo.value || null;
        const importeValor = document.getElementById("importe").value;
        const formaPago = document.getElementById("forma-pago").value;
        const fecha = inputFecha.value;
        const observaciones = document.getElementById("observaciones").value.trim() || null;

        if (!/^\d{7,8}$/.test(dni)) {
            mostrarMensaje("Ingrese un DNI válido de 7 u 8 números.", "red");
            return;
        }

        if (!socioActual) {
            await buscarSocioPorDni(dni);
            if (!socioActual) {
                mostrarMensaje("El socio debe estar registrado en este club antes de cobrar.", "red");
                return;
            }
        }

        if (!categoriaElegida) {
            mostrarMensaje("Seleccione la categoría.", "red");
            return;
        }

        if (concepto === "Cuota mensual" && !periodo) {
            mostrarMensaje("Seleccione el período de la cuota mensual.", "red");
            return;
        }

        const importeNum = Number(importeValor);
        if (!importeValor || importeNum <= 0) {
            mostrarMensaje("Ingrese un importe mayor a cero.", "red");
            return;
        }

        if (!fecha) {
            mostrarMensaje("Seleccione la fecha del cobro.", "red");
            return;
        }

        btnRegistrar.disabled = true;
        mostrarMensaje("Registrando cobro...", "#15365d");

        try {
            // Resolver socio_equipo_id (usar inscripción existente o crearla si eligió otra categoría)
            let inscripcionId = null;
            const inscripciones = socioActual.socio_equipos || [];
            const coincidencia = inscripciones.find(i => i.equipos?.nombre === categoriaElegida);

            if (coincidencia) {
                inscripcionId = coincidencia.id;
            } else {
                // Buscar o crear el equipo para esta organización
                let { data: eqExistente } = await supabaseClient
                    .from("equipos")
                    .select("id")
                    .eq("organizacion_id", organizacionIdActiva)
                    .eq("nombre", categoriaElegida)
                    .maybeSingle();

                let equipoId = eqExistente?.id;

                if (!equipoId) {
                    const { data: nuevoEq, error: errEq } = await supabaseClient
                        .from("equipos")
                        .insert([{
                            organizacion_id: organizacionIdActiva,
                            nombre: categoriaElegida,
                            categoria: categoriaElegida
                        }])
                        .select("id")
                        .single();

                    if (errEq) throw new Error("Error al crear categoría: " + errEq.message);
                    equipoId = nuevoEq.id;
                }

                const { data: nuevaIns, error: errIns } = await supabaseClient
                    .from("socio_equipos")
                    .insert([{
                        socio_id: socioActual.id,
                        equipo_id: equipoId
                    }])
                    .select("id")
                    .single();

                if (errIns) throw new Error("Error al vincular socio con categoría: " + errIns.message);
                inscripcionId = nuevaIns.id;
            }

            // Insertar el pago en 'pagos'
            const fechaIso = new Date(`${fecha}T12:00:00`).toISOString();

            const { error: errorPago } = await supabaseClient
                .from("pagos")
                .insert([{
                    organizacion_id: organizacionIdActiva,
                    socio_equipo_id: inscripcionId,
                    usuario_id: perfilActual.id,
                    concepto: concepto,
                    periodo: periodo,
                    importe: importeNum,
                    fecha_pago: fechaIso,
                    forma_pago: formaPago,
                    observaciones: observaciones
                }]);

            if (errorPago) {
                throw new Error("Error al guardar el cobro: " + errorPago.message);
            }

            mostrarMensaje("¡Cobro registrado correctamente!", "green");

            // Limpiar solo los campos del pago para permitir otro cobro rápido
            document.getElementById("importe").value = "";
            document.getElementById("observaciones").value = "";

        } catch (err) {
            console.error(err);
            mostrarMensaje(err.message, "red");
        } finally {
            btnRegistrar.disabled = false;
        }
    });
}

function mostrarMensaje(texto, color) {
    mensaje.textContent = texto;
    mensaje.style.color = color;
}

