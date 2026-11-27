
const formulario = document.getElementById("formulario-login");

if (formulario) {

    formulario.addEventListener("submit", async function (e) {

        e.preventDefault();

        const email = document.getElementById("nombre").value.trim();
        const password = document.getElementById("password").value;
        const mensaje = document.getElementById("mensaje-login");
        const boton = formulario.querySelector("button[type='submit']");

        // Limpiar mensajes
        mensaje.textContent = "";

        if (!email || !password) {
            mensaje.textContent = "Complete todos los campos.";
            mensaje.style.color = "red";
            return;
        }

        boton.disabled = true;
        boton.textContent = "INGRESANDO...";

        try {

            // 1. Autenticar usuario en Supabase
            const { data: authData, error: authError } =
                await supabaseClient.auth.signInWithPassword({
                    email: email,
                    password: password
                });

            if (authError) {
                throw new Error(authError.message);
            }

            const usuario = authData.user;

            // 2. Buscar perfil del usuario
            const { data: perfil, error: perfilError } =
                await supabaseClient
                    .from("perfiles")
                    .select("id, nombre, rol, organizacion_id, estado")
                    .eq("id", usuario.id)
                    .maybeSingle();

            if (perfilError) {
                throw new Error("No se pudo verificar el perfil.");
            }

            if (!perfil) {
                throw new Error("El usuario no tiene un perfil asignado.");
            }

            // 3. Comprobar si está activo
            if (perfil.estado !== true) {
                throw new Error("Usuario desactivado. Contacte al administrador.");
            }

            // 4. Comprobar rol
            if (
                perfil.rol !== "ADMIN" &&
                perfil.rol !== "ENCARGADO"
            ) {
                throw new Error("El usuario no tiene permisos de acceso.");
            }

            // 5. Guardar información del perfil
            sessionStorage.setItem(
                "perfilUsuario",
                JSON.stringify(perfil)
            );

            mensaje.textContent = "Ingreso correcto.";
            mensaje.style.color = "green";

            // 6. Ingresar al menú
            window.location.href = "menu.html";

        } catch (error) {

            // Cerrar sesión si el perfil no es válido
            await supabaseClient.auth.signOut();

            mensaje.textContent = error.message;
            mensaje.style.color = "red";

        } finally {

            boton.disabled = false;
            boton.textContent = "INGRESAR";

        }

    });

}
