# Robad Studio 1.9.102 - corrección de prueba Lua

Se corrigió una falsa falla en `test-robad-studio-api.js`: el test excluía `rayPart`, pero esperaba que el raycast no encontrara nada aunque `touchingPart` estaba superpuesta en la misma posición. Ahora comprueba que el raycast excluya `rayPart` y devuelva la otra pieza, verificando el filtrado real.

El worker permite hasta 12.000 caracteres para sus fixtures internos de prueba. Los endpoints del servidor continúan limitando los scripts publicados a 6.000 caracteres (`server.js`), sin cambios en esa protección.
