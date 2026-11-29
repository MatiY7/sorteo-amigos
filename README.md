# 🎲 Sorteo Amigos

**App web instalable (PWA) para sorteos con condiciones pensada para celular y grupos de amigos.**  
Funciona 100% en el navegador, sin cuentas, sin publicidad, **sin internet (offline)** y con **historial local** en cada dispositivo.

👉 **Probar ahora:** https://matiy7.github.io/sorteo-amigos/  
🤝 **Patrocinado por:** [Arginfo.com](https://arginfo.com) — *Noticias de Argentina, cotizaciones y servicios*

---

## ✨ Qué podés hacer

### 👥 Gestión de amigos / participantes
- Carga rápida uno por uno, **pegado masivo** (por línea, coma o tab) e **importación/exportación CSV y JSON**.
- Atributos editables por persona (`✏️`):
  - **Nivel / Puntaje (`0–100`)**: para balancear grupos, rankear o sembrar torneos.
  - **Peso / Probabilidad (`0.1–100`)**: para darle más o menos chances a cada uno.
  - **Rol / Categoría** (opcional, ej. *Arquero, Defensa, Delantero, Titular*): para repartir roles parejo entre equipos o filtrar quién entra al sorteo.
  - **Cabeza de serie / Capitán (`⭐`)**: para separar a los más fuertes en equipos distintos o encabezar llaves de torneo.
  - **Color de gajo** personalizado y **nota/apodo**.
- **Mis listas (`IndexedDB`)**: guardá distintas listas (*Fútbol 5*, *Asado*, *Juegos de mesa*, etc.), fijalas con estrella, duplicalas o cambiales el nombre.

---

### 🎯 4 modos de sorteo

1. **🎡 Ruleta animada**
   - Canvas 2D fluido con efectos de sonido sintetizados (Web Audio API), confeti o fuegos artificiales, vibración háptica en celular, **parada manual** y **rueda misteriosa** (`?`).
   - Respeta automáticamente todas las condiciones activas (filtros, probabilidades y auto-eliminación).

2. **📊 Posicionamiento / Podio**
   - Ordena a todos los participantes o arma un **Top N**.
   - 4 criterios configurables:
     - *Azar puro*
     - *Azar ponderado* (según el modo de probabilidad activo)
     - *Nivel + Suerte combinados* (con control deslizante de `0%` a `100%` de suerte)
     - *Estricto por nivel* (con desempate aleatorio)
   - Soporta **puestos fijos** (incluyendo *Último puesto*) y destacado opcional de último puesto (*"último paga"*).

3. **🏆 Elegir el mejor / Ganador**
   - **Ganador único**: selección directa con detalle de probabilidad.
   - **Varios ganadores (Top N)**: múltiples ganadores sin repetición.
   - **Mejor de N rondas**: acumula puntos a lo largo de *N* rondas con **desempate súbito automático** si hay empate en el primer puesto.
   - **Torneo por llaves (Bracket)**: arma cuartos, semis y final con *byes* automáticos, opción de **siembra por capitanes y nivel**, y cruces al azar o ponderados.
   - **Último en pie**: elimina uno a uno hasta revelar al único sobreviviente.
   - **Mejor puntaje**: elige al de mayor nivel (y desempata al azar si empatan).

4. **👥 Grupos / Equipos balanceados**
   - Dividí por **cantidad de grupos** (`2–24`) o por **integrantes por grupo**, con **nombres personalizados** (ej. `Claros, Oscuros`).
   - Motor de optimización por búsqueda local multi-intento (*Simulated Annealing*) que corre en milisegundos en el celular para:
     - **Balancear por nivel/puntaje** (minimiza diferencia total y promedio entre equipos).
     - **Repartir roles/categorías parejo** (ej. 1 arquero por equipo).
     - **Separar capitanes / cabezas de serie (`⭐`)** y sortear capitán si un grupo no tiene.
     - Manejar sobrantes: repartir en primeros grupos, al azar o dejar en **Suplentes (`🪑`)**.

---

### ⚙️ Motor unificado de condiciones (pestaña *Condiciones*)

Todas las reglas se pueden combinar con total libertad y aplican tanto a la ruleta como a los modos de sorteo:

| Categoría | Condiciones disponibles |
| :--- | :--- |
| **Probabilidad y equidad** | Todos iguales · Por peso manual · Por nivel/puntaje · **Compensación por historial** (`1 / (1 + victorias)`: quien ganó menos tiene más chance) |
| **Elegibilidad / Historial** | Auto-eliminar ganador tras girar · Excluir ganadores de los últimos *N* sorteos · Tope máximo de victorias |
| **Filtros** | Nivel mínimo / máximo · Incluir solo ciertos roles · Excluir ciertos roles |
| **Posicionamiento** | Fijar participantes a un puesto específico (`#1`, `#2`, …, `Último`) |
| **Reglas entre amigos (Grupos)** | **Deben ir JUNTOS** (`🤝`) · **Deben ir SEPARADOS** (`⚡`) · **Fijar en grupo específico** (`📌`) |
| **Transparencia** | Aleatoriedad criptográfica (`crypto.getRandomValues`) · **Modo semilla** determinista/reproducible · Hash de verificación |

Si dos reglas son matemáticamente imposibles (por ej. 3 personas que deben ir separadas en solo 2 grupos), el motor avisa exactamente qué regla entró en conflicto.

---

### 📤 Exportación y compartido

Desde cualquier resultado (en vivo, al terminar la ruleta o desde el historial):
- **💬 WhatsApp**: abre WhatsApp con el resultado prolijo en texto y emojis listo para enviar al grupo.
- **📤 Compartir nativo**: usa la Web Share API del celular (en móviles compatibles adjunta directo la **tarjeta PNG**).
- **📋 Copiar texto**: copia el resultado formateado al portapapeles.
- **🖼️ Tarjeta PNG HD**: genera una imagen lista para mandar o subir a historias, usando el tema de colores activo.
- **📄 TXT**, **📊 CSV** y **🔒 Auditoría JSON** (con hash de verificación y snapshot de condiciones).
- **🔗 Compartir lista por enlace (sin servidor)**: el botón **Compartir** comprime la lista, atributos y condiciones en la URL (LZString + CRC32) en modo *Edición completa* o *Solo girar*, con código QR descargable.

---

### 📱 Instalar en el celular (PWA)

1. Abrí https://matiy7.github.io/sorteo-amigos/ en el celular.
2. **Android (Chrome):** tocá `⋮` → **Instalar aplicación** (*Agregar a pantalla principal*).
3. **iPhone (Safari):** tocá el botón **Compartir** (cuadrado con flecha hacia arriba) → **Agregar a inicio**.

Queda instalada como app, abre a pantalla completa, funciona **offline** y guarda tu historial y listas localmente en tu dispositivo.

---

## 🗂️ Arquitectura del proyecto

Sin dependencias de runtime ni paso de build (ES Modules nativos):

```text
sorteo-amigos/
├── index.html            # Interfaz responsive, tabs accesibles, barra móvil y <dialog> nativos
├── styles.css            # Estilos mobile-first, container queries, tema claro/oscuro y safe-area
├── app.js                # Controlador principal, ruleta, ajustes, biblioteca y eventos
├── draw-engine.js        # Motor puro de elegibilidad, pesos, posicionamiento, mejor/torneo y solver de grupos
├── draw-studio.js        # Controlador UI de modos, condiciones, editor de participantes e historial
├── result-exporter.js    # Formateador de texto/WhatsApp/CSV/JSON y generador de tarjetas PNG en Canvas
├── wheel-engine.js       # Renderizado Canvas 2D y animación de la ruleta
├── state-manager.js      # Estado inmutable, undo/redo, migraciones y persistencia en localStorage
├── wheel-library.js      # Persistencia de múltiples listas en IndexedDB
├── share-codec.js        # Compresión LZString + CRC32 para links compartibles sin backend
├── audio-engine.js       # Efectos de sonido sintetizados con Web Audio API
├── i18n.js & lang/       # Traducciones (Español por defecto + 9 idiomas)
├── manifest.json & sw.js # Configuración PWA y Service Worker offline
└── tests/
    └── draw-engine.test.mjs  # Tests unitarios del motor, codec y exportador (node:test)
```

---

## 🛠️ Desarrollo local y tests

No necesitás instalar paquetes ni ejecutar compiladores:

```bash
# 1. Levantar servidor estático local
python3 -m http.server 8765
# Abrí http://localhost:8765

# 2. Correr tests unitarios (requiere Node.js 18+)
node --test tests/draw-engine.test.mjs
```

### Deploy en GitHub Pages
Cualquier `git push` a la rama `main` publica automáticamente los cambios en https://matiy7.github.io/sorteo-amigos/ gracias a `.nojekyll` y rutas relativas (`./`).

---

## 📄 Licencia y créditos

Basado originalmente en [`alsatianco/spin-the-wheel`](https://github.com/alsatianco/spin-the-wheel) bajo **Licencia MIT** (ver [LICENSE](./LICENSE)).
