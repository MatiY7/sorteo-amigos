# Sorteo Amigos

Fork mejorado de [`alsatianco/spin-the-wheel`](https://github.com/alsatianco/spin-the-wheel) (Licencia MIT) pensado para usar desde el celular con amigos, con historial local, motor completo de condiciones y exportación de resultados en múltiples formatos.

## Funcionalidades principales

### 1. Participantes con atributos (pestaña **Amigos**)
- Alta rápida uno por uno, pegado masivo o importación CSV/JSON.
- Edición de detalles por participante (diálogo nativo):
  - **Nivel / Puntaje** (`0–100`)
  - **Peso / Probabilidad** (`0.1–100`)
  - **Rol / Categoría** (ej. *Arquero, Defensa, Delantero, Titular*)
  - **Cabeza de serie / Capitán ⭐**
  - **Nota / Apodo**
- Guardado de múltiples listas de amigos en **IndexedDB** (*Mis listas*).

### 2. Cuatro modos de sorteo
- **🎡 Ruleta**: giro animado con Canvas 2D, sonido sintetizado, confeti/fuegos artificiales, parada manual, ruleta misteriosa y respeto total de condiciones activas.
- **📊 Posicionamiento**: ordena a todos o arma un Top N con 4 criterios (*Azar puro*, *Azar ponderado*, *Nivel + Suerte combinados* con slider 0–100%, o *Estricto por nivel con desempate aleatorio*), puestos fijos y destacado opcional de último puesto.
- **🏆 Elegir el mejor**:
  - Ganador único
  - Varios ganadores (Top N sin repetición)
  - Mejor de N rondas (acumulación de puntos + desempate súbito automático)
  - Torneo por llaves (cuartos, semis, final, siembra por capitanes/nivel y *byes* automáticos)
  - Último en pie (eliminación secuencial)
  - Mejor puntaje (con desempate aleatorio)
- **👥 Grupos / Equipos**:
  - Dividir por cantidad de grupos o tamaño por grupo, con nombres personalizados.
  - Optimización por búsqueda local multi-intento (*Simulated Annealing*) para balancear por nivel/puntaje, repartir roles parejo y separar capitanes ⭐.
  - Manejo de sobrantes (repartir en primeros grupos, al azar o dejar en **Suplentes 🪑**).

### 3. Motor unificado de Condiciones (pestaña **Condiciones**)
- **Probabilidad y equidad**: todos iguales, por peso manual, por nivel/puntaje o **compensación por historial** (quien ganó menos tiene más chances).
- **Auto-eliminar ganador** al girar la ruleta.
- **Excluir ganadores de los últimos N sorteos** y **tope máximo de victorias**.
- **Filtros por rango de nivel** (mín./máx.) y **chips de incluir/excluir roles**.
- **Puestos fijos** para posicionamiento (incluido *Último puesto*).
- **Reglas entre participantes** para grupos: **Deben ir JUNTOS**, **Deben ir SEPARADOS** y **Fijar en grupo específico**, con indicador automático de cumplimiento (✅ / ⚠️).
- **Semilla reproducible** anti-trampa con hash de verificación.

### 4. Historial local y Exportación (pestaña **Historial** y botón **Exportar**)
- Todos los sorteos se guardan localmente en el dispositivo (`localStorage` + listas en `IndexedDB`), con filtros por tipo y estadísticas de victorias.
- Cada resultado (en vivo o desde el historial) se puede exportar como:
  - **💬 WhatsApp** (texto formateado con emojis y hash listo para enviar al grupo)
  - **📤 Compartir nativo** (Web Share API con tarjeta PNG adjunta en móviles compatibles)
  - **📋 Copiar texto**
  - **🖼️ Tarjeta PNG HD** generada en el navegador con el tema activo
  - **📄 TXT**, **📊 CSV** y **🔒 Auditoría JSON**
- Backup completo JSON de listas, condiciones e historial.

## Cómo ejecutarlo localmente

No requiere build ni dependencias externas:

```bash
python3 -m http.server 8765
```

Luego abrí `http://localhost:8765` en tu navegador (o la IP local de tu PC desde el celular en la misma red Wi-Fi).

Para correr los tests del motor de sorteos:

```bash
node --test tests/draw-engine.test.mjs
```

## Cómo usarlo en el celular con amigos

Subí esta carpeta como sitio estático gratis (por ejemplo a **GitHub Pages**, **Vercel** o **Cloudflare Pages**). Al abrir el link desde Chrome (Android) o Safari (iPhone):
1. Tocá **Compartir → Agregar a pantalla de inicio** (iOS) o **Instalar app** (Android).
2. Queda instalada como **PWA** y funciona incluso **sin conexión** con historial local en cada celular.

## Licencia

Basado en `alsatianco/spin-the-wheel` bajo licencia **MIT** (ver [LICENSE](./LICENSE)).
