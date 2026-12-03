# Cotizador de impresión 3D (FDM)

Calculadora de precios para el equipo de ventas. Se sube el modelo, se eligen 5 opciones y se obtienen tres precios: **mínimo**, **recomendado** y **premium**, cada uno con su margen. Disponible en español e inglés.

Es una página estática: no tiene servidor ni instalación, y el archivo del cliente nunca sale del navegador.

## Uso (ventas)

1. Arrastra el archivo: **STL, 3MF, OBJ o G-code**.
   - **Precio exacto:** en Bambu Studio, lamina y usa *Exportar → Exportar archivo de placa laminada* (`.gcode.3mf`), o guarda el proyecto ya laminado. Se leen el tiempo, los gramos, el material y los colores reales. Si hay más de un filamento, se marca *Multicolor* automáticamente.
   - **Precio estimado:** con un STL/OBJ/3MF sin laminar se calcula volumen, superficie, voladizos (soportes) y complejidad, y a partir de eso se estiman el peso y el tiempo.
   - **Sin archivo:** "Ingresar peso y tiempo a mano": gramos y el tiempo en tres casillas **h · m · s** (en 0 por defecto), tal como lo muestra Bambu Studio.
   - Del G-code de cada placa también se leen los **cambios de color** del AMS y los gramos de **purga y torre** (ya vienen incluidos en el peso de Bambu Studio; se muestran para ver cuánto cuesta el multicolor).
2. Elige material, cantidad, acabado (Ninguno · Lijado · Pintado · Multicolor) y entrega (Normal · Urgente). Impresora, calidad, complejidad y "otro insumo" están en **Opciones avanzadas**.
   - **Piezas en el archivo:** si la placa trae varias piezas iguales (ej. 12 llaveros), pon cuántas: el tiempo y los gramos se reparten entre ellas.
   - **Impresora:** P2S o H2C, cada una con su costo por hora.
   - **Packaging** (por defecto *Sin*; Básico · Regalo), **insumos** (solo los que agregas con "+ Agregar insumo…", con la cantidad por pieza; se quitan con ✕), **envío** (sale como "Gastos adicionales de envío"), **método de pago** (Efectivo, Yappy, Transferencia; si algún día hay tarjeta con comisión, se agrega en Administración → Métodos de pago y el precio la cubre) y **ITBMS 7 %** (se suma al final y no cuenta como ganancia).
   - **Varios modelos en una cotización:** en "Modelos de la cotización" usa **+ Agregar modelo** (o suelta varios archivos a la vez: cada uno crea su modelo). Cada modelo tiene su propio archivo o peso/tiempo a mano, material, cantidad, acabado, piezas en el archivo, insumos, impresora, calidad y complejidad; haz clic en un modelo para editarlo y en ✕ para quitarlo. La tarjeta **Pedido** (packaging, pago, envío, entrega e ITBMS) aplica a toda la cotización. Cada modelo muestra la parte del precio recomendado que le toca.
3. Cotiza el precio **Recomendado**. Si el cliente negocia, escribe el precio en "Precio negociado" para ver el semáforo:
   - 🟢 margen saludable · 🟡 margen bajo · 🔴 requiere aprobación (por debajo del margen mínimo).
   - El precio negociado es el **total de la orden** (sin ITBMS). Al llenarlo, la cotización y el PDF usan ese total: cada pieza vale total ÷ piezas totales, sin descuentos ni líneas de preparación, packaging o envío (van dentro del total). El margen y la ganancia de la orden solo se ven en pantalla y en el historial, no en la cotización.
4. **Desglose del precio:** debajo de los precios se ve en qué se va cada dólar (filamento, máquina, riesgo, mano de obra, insumos, packaging, envío, comisión, ganancia e ITBMS) con barras y el margen. Se puede ver para el mínimo, el recomendado, el premium o el precio negociado.
5. Usa "Copiar cotización" para WhatsApp o correo, o "Imprimir / PDF".
   - El PDF se titula **Cotización de Vertex Studio #AAAAMMDDxxxx**: la fecha más 4 cifras al azar que no se repiten el mismo día en ese navegador. El número cambia cuando cambia la cotización. Ya no salen el título de la pestaña ni la dirección del sitio en los bordes de la página.

En el visor 3D, las caras en naranja necesitan soporte.

## Cómo se calcula el precio

```
Por pieza   = material + máquina + postproceso + acabado + riesgo   (tiempo de impresión de UNA pieza)
              + ganancia (la MAYOR entre el margen objetivo por complejidad y la meta mensual por hora)
              → el precio por pieza (y por gramo) es el mismo para 1 o 9 piezas; solo baja con
                el descuento por cantidad (10+ → 5 %, 25+ → 10 %, 50+ → 15 %)
Preparación = (tiempo de preparación de la impresora + preparación del pedido) + ganancia, UNA vez
              → tiempo de máquina = preparación + impresión por pieza × cantidad   (5 min + 7 min × 20)
Producto    = preparación + pieza × cantidad × (1 − descuento)
              nunca por debajo del margen mínimo (35 %) ni del pedido mínimo ($5);
              si el mínimo o el redondeo suben el precio, la diferencia va a la preparación
Empaquetado = insumos (consumibles) + packaging, al costo   → "Gastos adicionales de empaquetado"
Envío       = costo del envío, al costo                      → "Gastos adicionales de envío"
Precio      = (producto + empaquetado + envío) ÷ (1 − comisión del método de pago), redondeado a $0.50
Cliente     = precio + ITBMS (si aplica)
Margen      = (precio − comisión − empaquetado − envío − costo) ÷ (precio − comisión − empaquetado − envío)
```

- **Tiempo de preparación:** de un archivo de Bambu Studio se calcula como *total estimado − tiempo del modelo* (calentado, nivelado, calibración). En un STL se usa el calentado de la estimación (6 min). A mano se escribe en sus propias casillas h · m · s.
- **Alerta de precio por gramo:** compara solo el precio de las piezas (sin preparación, insumos, packaging ni envío) contra la referencia de mercado.
- **La cotización para el cliente** (copiar o PDF) lista las piezas con precio por pieza, la preparación, los gastos adicionales de empaquetado y de envío, el subtotal y el total con **cada método de pago** (los que no cobran comisión van juntos).

Así el **mínimo** sigue garantizando el margen mínimo aunque se cobre con tarjeta, se incluya el envío o se agregue packaging: la comisión y el envío no se comen la ganancia.

- **Meta mensual ($300):** se reparte entre las horas de máquina que esperas vender al mes (120 h por defecto, o sea $2.50 por hora). Las impresiones largas quedan protegidas porque nunca ocupan la impresora sin aportar a la meta.
- **Complejidad 1–5:** el sistema la propone combinando detalle (superficie de la pieza respecto a su caja envolvente: una placa plana o delgada no cuenta como detallada), voladizos (% de la superficie que necesita soporte, sin contar el primer milímetro sobre la cama) y esbeltez (piezas altas y delgadas). Sube el tiempo, el riesgo, el postproceso y el margen. **Tú decides:** cámbiala en el selector "Complejidad" de cada modelo o haciendo clic en los puntos del análisis; "Automática (n)" vuelve a la propuesta.
- **Sin quedar caros:** si el precio por gramo supera la referencia de mercado ($0.50/g en pedidos de 30 g o más), aparece una alerta.

Ejemplos con la configuración inicial (PLA, P2S, datos exactos):

| Pieza | Costo | Mínimo | Recomendado | Premium |
|---|---|---|---|---|
| 15 g · 0.7 h · simple | $1.88 | $5.00 | $5.00 | $6.00 |
| 50 g · 2 h · simple | $3.37 | $5.50 | $10.00 | $12.00 |
| 120 g · 5 h · media | $7.27 | $11.50 | $22.00 | $26.00 |
| 300 g · 14 h · compleja | $17.11 | $26.50 | $54.50 | $65.50 |

(Sin packaging ni envío, pago en efectivo. Los gastos fijos del mes no se suman a la cotización: se pagan del fondo del negocio, ver Pedidos.)

## Historial y PO (nube)

Con Firebase configurado, arriba a la derecha aparece **Iniciar sesión** (cuenta de Google). La cotización solo se guarda al pulsar **Guardar en historial** (copiar o imprimir no guardan, para poder hacer vistas previas), con su número, el cliente (nombre, contacto y tipo: Individual, Empresa…), la categoría de lo impreso (Electrónica, Marketing, Geek…) y el vendedor. El tipo y la categoría se eligen de una lista (Administración → Clientes) o se escriben nuevos; servirán para separar los ingresos en el panel de ventas. En **Historial** se filtra por mes, estado o cliente, y cada cotización se marca como **PO** (precio final pagado y fecha) o **Perdida**. Un admin puede borrar cotizaciones (🗑, con confirmación). El resumen muestra cotizaciones, PO, conversión, ventas y, para el admin, la ganancia real contra la meta mensual. Configuración paso a paso: [docs/FIREBASE.md](docs/FIREBASE.md).

## Relleno

Cada modelo tiene su **Relleno (%)** (15 % por defecto, configurable en Administración → Complejidad y estimación). En un STL u OBJ cambia el peso y el tiempo estimados. Con un archivo laminado se toma el relleno del archivo y el campo queda bloqueado, porque ya está incluido en el peso y el tiempo exactos; un 3MF sin laminar también trae su relleno del proyecto. Cada cotización guarda el relleno de cada modelo.

## Colores de filamento

Cada modelo lleva su color (lista en Administración → Filamentos → Colores). Para multicolor se agregan varios colores con los gramos de cada uno; solo cuenta la proporción. Con un archivo laminado de Bambu Studio los colores y gramos se llenan solos, con el color de la lista más parecido al del archivo. Cada cotización guarda material, color y gramos de cada modelo, y Historial y Pedidos se filtran por color.

## Dashboard de ingresos

Con sesión iniciada, **Dashboard** muestra los ingresos de las PO (precio final, sin ITBMS) por la fecha de la PO, con un periodo a elegir (este mes, 3 o 12 meses, este año o todo). Tiene tres secciones, una a la vez: **Resumen** (ingresos, pedidos, ticket promedio, conversión y, para el admin, ganancia y margen, más los ingresos por mes), **Tipo de cliente** y **Categoría** (de mayor a menor ingreso, con pedidos y ticket promedio). Colores sólidos y diseño que se adapta del celular al escritorio. El cálculo está en `js/dashboard.js`.

## Pedidos y reparto del margen

Con sesión iniciada, arriba aparece **Cotizar | Pedidos**. Pedidos lista las cotizaciones marcadas como PO (filtro por mes o todos) y, para el admin, cómo se reparte el margen de cada una, en este orden:

1. **Costos del pedido:** los que se guardaron al cotizar (filamento, luz, desgaste, mano de obra, riesgo, insumos, packaging, envío y comisión de pago). Margen = precio final pagado − todo eso.
2. **Fondo del negocio (20 % del margen):** de ahí salen los pagos fijos de cada mes.
3. **Recuperación de inversión (15 % de lo que queda):** solo si la PO usó una impresora o un filamento que financió un integrante y aún no está pagado; va a esa persona hasta llegar a lo invertido + 5 %. Ya pagado, el paso se omite.
   - Un filamento financiado es un material y, si se indica, un color (por ejemplo PLA Blanco). Cuenta la parte de la PO hecha con él, por **gramos × costo por kg** del material: 20 g de TPU pesan el doble que 20 g de PLA. Si la PO usó 30 % (por valor) de tu filamento, recibes el 30 % del 15 %.
   - Una impresora financiada cuenta como uso completo. Si los activos usados suman más del 100 %, se reparten el 15 % en proporción.
4. **Integrantes:** lo que queda, en partes iguales entre las personas con rol **admin** en Firebase (`members`). Los vendedores no entran en el reparto.

Los porcentajes y las inversiones (nombre, integrante, activo y monto) se editan en Administración → Reparto. Para sumar un integrante, se le da rol admin en `members`. En config.json cada integrante se guarda con un código derivado de su correo, no con el correo. Lo recuperado se calcula con todas las PO en orden de fecha. El cálculo está en `js/split.js`.

## Administración

Botón **Administración** → PIN (por defecto **`1234`**, cámbialo en *PIN y avanzado*). El panel está dividido en secciones con ícono: Impresoras, Costos de operación, Precios y metas, Complejidad y estimación, Filamentos, Insumos, Packaging, Envíos, Métodos de pago y PIN y avanzado.

Ahí se editan las dos impresoras, la electricidad, el ITBMS, el packaging, los costos de envío, las comisiones de pago, la mano de obra, la meta mensual, los márgenes, los costos por kg de cada material y la calibración, y el reparto de los pedidos (porcentajes e inversiones). Los cambios se guardan en ese navegador. **Para que todo el equipo use los mismos valores**, pulsa *Exportar config.json* y sube ese archivo a la raíz del repositorio. La app lo carga automáticamente.

Las listas de **filamentos, insumos, packaging, envíos y métodos de pago** se editan como tablas: *Agregar* crea una fila nueva y ✕ la quita.

Con el panel desbloqueado se ve además el detalle de tarifas (costo por hora, minutos de mano de obra) de cada cotización.

> El PIN evita cambios accidentales, pero en una página estática no oculta los costos a alguien con conocimientos técnicos.

### Valores iniciales que conviene revisar

| Parámetro | Valor | Fuente |
|---|---|---|
| Electricidad | $0.25/kWh | dato del negocio |
| Filamentos (puestos en Panamá, por aire) | PLA $29.13 · PETG $28.06 · ABS $30.20 · ASA $45.18 · TPU $58.02 por kg | hoja de costos (precio + envío + ITBMS + casillero) |
| Meta mensual | $300 | dato del negocio |
| Precio P2S Combo | $799 | supuesto |
| Vida útil P2S | 8000 h | hoja de costos |
| Consumo imprimiendo | según el material (PLA 0.20 · PETG 0.24 · ABS 0.33 · ASA 0.35 · TPU 0.16 kW) + AMS 0.12 kW | hoja de costos |
| Mano de obra | $6/h | supuesto (pon 0 si tu tiempo cuenta como ganancia) |
| Horas vendibles/mes | 120 h | supuesto |
| PLA-CF | $35/kg | supuesto |
| Riesgo de fallos | 6 % · 8 % · 10 % · 14 % · 18 % según complejidad | hoja de costos (10 % en complejidad media) |
| Precio H2C | $2,400 | supuesto (sin módulo láser) |
| Vida útil / consumo H2C | 10000 h · según el material (PLA 0.20 · PETG 0.193 · ABS 0.30 · ASA 0.32 · TPU 0.16 kW) | hoja de costos |
| Gastos fijos al mes | $0 en la cotización | se pagan del fondo del negocio (20 % del margen de cada PO) |
| Packaging básico | $0.18/u + $0.10/pedido | supuesto (bolsa + sticker; tarjeta) |
| Packaging regalo | $0.85/u + $0.25/pedido | supuesto (caja kraft) |
| Envío | $0 · $4 · $7 · $6 | supuesto (retiro, ciudad, Oeste/Este, interior) |
| Métodos de pago | Efectivo, Yappy, Transferencia (0 %) | sin POS ni links de pago por ahora |
| ITBMS | 7 % | tasa general de Panamá |

### Calibración

La estimación desde STL es aproximada. Para afinarla, compara 10 a 20 piezas: anota el peso y el tiempo que da la calculadora con un STL, y luego lo que da Bambu Studio al laminar el mismo modelo. Ajusta *Calibración de peso* y *Calibración de tiempo* con el promedio de real ÷ estimado.

## Publicar para el equipo (GitHub Pages)

*Settings → Pages → Deploy from a branch →* `master` / raíz. GitHub Pages gratis requiere que el repo sea público. El equipo solo necesita el enlace.

Para probar en local:

```bash
npm start
```

## Desarrollo

```bash
npm install
```

```bash
npm test
```

```
index.html        interfaz
css/styles.css    estilos (tema claro/oscuro automático)
js/config.js      valores por defecto y carga de configuración
js/pricing.js     motor de precios (funciones puras)
js/split.js       reparto del margen de cada PO (funciones puras)
js/dashboard.js   datos del dashboard de ingresos (funciones puras)
js/records.js     registros del historial y resumen del mes
js/cloud.js       Firebase: sesión, historial y PO
js/geometry.js    análisis de malla, complejidad y estimación de peso/tiempo
js/parsers.js     STL, OBJ, 3MF (Bambu Studio) y G-code
js/viewer.js      visor 3D (three.js)
js/i18n.js        textos ES/EN
js/app.js         interfaz
test/             pruebas (node --test)
```

three.js y fflate se cargan desde jsDelivr con versiones fijas; `npm install` solo hace falta para las pruebas.

## Próxima etapa: gestión de impresoras (modo LAN)

Las impresoras Bambu en modo LAN exponen un broker **MQTT sobre TLS (puerto 8883)** con el código de acceso de la impresora, más FTPS para subir archivos. Un navegador no puede conectarse directo a MQTT/TLS, así que el plan es:

1. **Puente local** (un pequeño servicio Node en un PC o Raspberry Pi de la misma red) que se conecta a cada impresora y expone una API/WebSocket simple.
2. **Panel de impresoras**: estado en vivo (imprimiendo, progreso, temperaturas, AMS, errores) de cada equipo.
3. **De la cotización al trabajo**: una cotización aprobada se convierte en un trabajo en cola, se envía el `.gcode.3mf` a la impresora y se registra el tiempo y el material reales.
4. **Cierre del ciclo**: los datos reales alimentan la calibración automática y el seguimiento de la meta mensual (vendido contra meta).

La configuración ya separa la impresora como un objeto propio, para convertirla en una lista de equipos cuando lleguemos a esa etapa.
