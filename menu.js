// ======================================
// VERIFICACIÓN DE SESIÓN Y PERMISOS
// ======================================

const botonCerrarSesion = document.getElementById("btn-cerrar");
const infoUsuarioDiv = document.getElementById("info-usuario");
const bloqueSelectorClub = document.getElementById("bloque-selector-club");
const selectClubAdmin = document.getElementById("select-club-admin");

// Ocultar selector por defecto hasta confirmar si es ADMIN
if (bloqueSelectorClub) {
    bloqueSelectorClub.style.display = "none";
}

// Verificar usuario al ingresar al menú
async function verificarSesion() {

    try {

        // 1. Comprobar sesión activa
        const { data, error } = await supabaseClient.auth.getSession();

        if (error || !data.session) {
            sessionStorage.removeItem("perfilUsuario");
            window.location.href = "index.html";
            return;
        }

        // 2. Obtener usuario autenticado
        const usuario = data.session.user;

        // 3. Consultar perfil actualizado
        const { data: perfil, error: perfilError } = await supabaseClient
            .from("perfiles")
            .select("id, nombre, rol, organizacion_id, estado")
            .eq("id", usuario.id)
            .maybeSingle();

        if (perfilError || !perfil) {
            throw new Error("No se pudo verificar el perfil.");
        }

        // 4. Comprobar estado
        if (perfil.estado !== true) {
            throw new Error("Usuario desactivado.");
        }

        // 5. Comprobar permisos
        if (perfil.rol !== "ADMIN" && perfil.rol !== "ENCARGADO") {
            throw new Error("Rol sin permisos de acceso.");
        }

        // 6. Guardar información del perfil en sessionStorage
        sessionStorage.setItem("perfilUsuario", JSON.stringify(perfil));

        // 7. Mostrar datos según el rol
        if (perfil.rol === "ADMIN") {

            infoUsuarioDiv.innerHTML = `
                <label>${perfil.nombre || usuario.email}</label>
                <span>Rol: ADMINISTRADOR GENERAL</span>
            `;

            // Mostrar selector de clubes solo para el ADMIN
            if (bloqueSelectorClub && selectClubAdmin) {
                bloqueSelectorClub.hidden = false;
                bloqueSelectorClub.style.display = "flex";
                await cargarClubesParaAdmin();
            }

        } else {

            // Asegurar que el ENCARGADO nunca vea el selector de clubes
            if (bloqueSelectorClub) {
                bloqueSelectorClub.hidden = true;
                bloqueSelectorClub.style.display = "none";
            }

            // Buscar nombre del club del encargado
            let nombreClub = "Sin club asignado";

            if (perfil.organizacion_id) {
                const { data: org } = await supabaseClient
                    .from("organizaciones")
                    .select("nombre")
                    .eq("id", perfil.organizacion_id)
                    .maybeSingle();

                if (org && org.nombre) {
                    nombreClub = org.nombre;
                }
            }

            // Guardar la organización activa para Registro, Cobros y Consultas
            sessionStorage.setItem("organizacionActivaId", perfil.organizacion_id || "");

            infoUsuarioDiv.innerHTML = `
                <label>${perfil.nombre || usuario.email}</label>
                <span>Club: ${nombreClub} (${perfil.rol})</span>
            `;
        }

    } catch (error) {

        console.error(error.message);

        await supabaseClient.auth.signOut();

        sessionStorage.removeItem("perfilUsuario");
        sessionStorage.removeItem("organizacionActivaId");

        alert(error.message);

        window.location.href = "index.html";
    }
}

// Cargar lista de clubes en el desplegable solo para ADMIN
async function cargarClubesParaAdmin() {
    const { data: clubes, error } = await supabaseClient
        .from("organizaciones")
        .select("id, nombre")
        .order("nombre", { ascending: true });

    if (error || !clubes) {
        console.error("No se pudieron cargar los clubes:", error?.message);
        return;
    }

    clubes.forEach(club => {
        const opcion = document.createElement("option");
        opcion.value = club.id;
        opcion.textContent = club.nombre;
        selectClubAdmin.appendChild(opcion);
    });

    const clubGuardado = sessionStorage.getItem("organizacionActivaId");
    if (clubGuardado) {
        selectClubAdmin.value = clubGuardado;
    } else {
        sessionStorage.setItem("organizacionActivaId", "TODOS");
    }

    selectClubAdmin.addEventListener("change", function () {
        sessionStorage.setItem("organizacionActivaId", selectClubAdmin.value);
    });
}

// Ejecutar verificación
verificarSesion();


// ======================================
// CERRAR SESIÓN
// ======================================

if (botonCerrarSesion) {

    botonCerrarSesion.addEventListener("click", async function () {

        const confirmar = confirm("¿Está seguro de que desea cerrar sesión?");

        if (!confirmar) {
            return;
        }

        botonCerrarSesion.disabled = true;

        const { error } = await supabaseClient.auth.signOut();

        if (error) {
            alert("Error al cerrar sesión: " + error.message);
            botonCerrarSesion.disabled = false;
            return;
        }

        sessionStorage.removeItem("perfilUsuario");
        sessionStorage.removeItem("organizacionActivaId");

        window.location.href = "index.html";

    });

}
