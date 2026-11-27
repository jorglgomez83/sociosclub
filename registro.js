// ======================================
// REGISTRO DE SOCIOS POR ORGANIZACIÓN
// ======================================

const formulario = document.getElementById("formulario-registro");
const infoClubDiv = document.getElementById("info-club-registro");
const mensaje = document.getElementById("mensaje-registro");
const btnGuardar = document.getElementById("btn-guardar-socio");

let perfilActual = null;
let organizacionIdActiva = null;

// 1. Verificar sesión y detectar la organización del usuario
async function iniciarRegistro() {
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

        // Si es ENCARGADO, usa siempre su propia organizacion_id
        // Si es ADMIN, usa la organización elegida en el menú
        if (perfilActual.rol === "ADMIN") {
            const orgSeleccionada = sessionStorage.getItem("organizacionActivaId");
            if (!orgSeleccionada || orgSeleccionada === "TODOS") {
                alert("Como Administrador, selecciona un club en el Menú Principal antes de registrar socios.");
                window.location.href = "menu.html";
                return;
            }
            organizacionIdActiva = orgSeleccionada;
        } else {
            organizacionIdActiva = perfilActual.organizacion_id;
        }

        if (!organizacionIdActiva) {
            alert("Tu usuario no tiene un club asignado. Contacta al administrador.");
            window.location.href = "menu.html";
            return;
        }

        // Mostrar únicamente el nombre de SU propio club
        const { data: org } = await supabaseClient
            .from("organizaciones")
            .select("nombre")
            .eq("id", organizacionIdActiva)
            .maybeSingle();

        if (infoClubDiv) {
            infoClubDiv.innerHTML = `<label>Club: ${org?.nombre || "Institución"}</label>`;
        }

    } catch (err) {
        console.error("Error al iniciar registro:", err);
        window.location.href = "menu.html";
    }
}

iniciarRegistro();

// 2. Guardar Socio, Tutor (si hay), Categoría en su organización y Pago inicial (si hay)
if (formulario) {
    formulario.addEventListener("submit", async function (e) {
        e.preventDefault();

        const dni = document.getElementById("dni").value.trim();
        const fecha = document.getElementById("fecha").value || null;
        const apellido = document.getElementById("apellido").value.trim();
        const nombre = document.getElementById("nombre").value.trim();
        const telefono = document.getElementById("telefono").value.trim() || null;
        const email = document.getElementById("email").value.trim() || null;
        const categoriaElegida = document.getElementById("categoria").value;
        const tutorTexto = document.getElementById("tutor").value.trim();
        const concepto = document.getElementById("cuota").value;
        const formaPago = document.getElementById("pago").value;
        const importeValor = document.getElementById("importe").value;
        const acepto = document.getElementById("acepto").checked;

        // Validaciones
        if (!/^\d{7,8}$/.test(dni)) {
            mostrarMensaje("Ingrese un DNI válido de 7 u 8 números.", "red");
            return;
        }
        if (apellido.length < 2 || nombre.length < 2) {
            mostrarMensaje("Ingrese apellido y nombre completos.", "red");
            return;
        }
        if (!categoriaElegida) {
            mostrarMensaje("Seleccione una categoría.", "red");
            return;
        }
        if (!acepto) {
            mostrarMensaje("Debe aceptar el reglamento.", "red");
            return;
        }

        const importeNum = importeValor === "" ? 0 : Number(importeValor);
        if (importeNum < 0) {
            mostrarMensaje("El importe no puede ser negativo.", "red");
            return;
        }
        if (importeNum > 0 && (!concepto || !formaPago)) {
            mostrarMensaje("Si ingresa un importe, seleccione Concepto y Forma de Pago.", "red");
            return;
        }

        btnGuardar.disabled = true;
        mostrarMensaje("Guardando socio...", "#15365d");

        try {
            // PASO A: Si escribió tutor, guardarlo en 'tutores' de esta organización
            let tutorId = null;
            if (tutorTexto.length > 0) {
                const partes = tutorTexto.split(" ");
                const tutorApellido = partes[0] || tutorTexto;
                const tutorNombre = partes.slice(1).join(" ") || "-";

                const { data: nuevoTutor, error: errorTutor } = await supabaseClient
                    .from("tutores")
                    .insert([{
                        organizacion_id: organizacionIdActiva,
                        apellido: tutorApellido,
                        nombre: tutorNombre
                    }])
                    .select("id")
                    .single();

                if (errorTutor) throw new Error("Error al guardar tutor: " + errorTutor.message);
                tutorId = nuevoTutor.id;
            }

            // PASO B: Insertar el socio en 'socios' de esta organización
            const { data: nuevoSocio, error: errorSocio } = await supabaseClient
                .from("socios")
                .insert([{
                    organizacion_id: organizacionIdActiva,
                    tutor_id: tutorId,
                    apellido: apellido,
                    nombre: nombre,
                    dni: dni,
                    fecha_nacimiento: fecha,
                    telefono: telefono,
                    email: email
                }])
                .select("id")
                .single();

            if (errorSocio) {
                if (errorSocio.code === "23505") {
                    throw new Error("Ya existe un socio registrado con ese DNI en este club.");
                }
                throw new Error("Error al guardar socio: " + errorSocio.message);
            }

            // PASO C: Buscar si ya existe esa categoría en 'equipos' para ESTA organización, o crearla
            let { data: equipoExistente } = await supabaseClient
                .from("equipos")
                .select("id")
                .eq("organizacion_id", organizacionIdActiva)
                .eq("nombre", categoriaElegida)
                .maybeSingle();

            let equipoIdFinal = equipoExistente?.id;

            if (!equipoIdFinal) {
                const { data: nuevoEquipo, error: errorEq } = await supabaseClient
                    .from("equipos")
                    .insert([{
                        organizacion_id: organizacionIdActiva,
                        nombre: categoriaElegida,
                        categoria: categoriaElegida
                    }])
                    .select("id")
                    .single();

                if (errorEq) throw new Error("Error al asignar categoría: " + errorEq.message);
                equipoIdFinal = nuevoEquipo.id;
            }

            // PASO D: Vincular socio con su categoría en 'socio_equipos'
            const { data: inscripcion, error: errorInscripcion } = await supabaseClient
                .from("socio_equipos")
                .insert([{
                    socio_id: nuevoSocio.id,
                    equipo_id: equipoIdFinal
                }])
                .select("id")
                .single();

            if (errorInscripcion) throw new Error("Error al inscribir categoría: " + errorInscripcion.message);

            // PASO E: Si ingresó importe > 0, registrar el pago inicial en 'pagos'
            if (importeNum > 0) {
                const periodoActual = new Date().toISOString().slice(0, 7);
                const { error: errorPago } = await supabaseClient
                    .from("pagos")
                    .insert([{
                        organizacion_id: organizacionIdActiva,
                        socio_equipo_id: inscripcion.id,
                        usuario_id: perfilActual.id,
                        concepto: concepto,
                        periodo: periodoActual,
                        importe: importeNum,
                        forma_pago: formaPago
                    }]);

                if (errorPago) throw new Error("Socio guardado, pero hubo error en el pago: " + errorPago.message);
            }

            mostrarMensaje("¡Socio registrado correctamente!", "green");
            formulario.reset();

        } catch (err) {
            console.error(err);
            mostrarMensaje(err.message, "red");
        } finally {
            btnGuardar.disabled = false;
        }
    });
}

function mostrarMensaje(texto, color) {
    mensaje.textContent = texto;
    mensaje.style.color = color;
}
