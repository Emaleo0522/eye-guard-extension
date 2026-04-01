# Eye Guard

Extensión de Chrome para cuidar tus ojos y mejorar tus hábitos frente a la pantalla. Aplica la regla 20-20-20, recordatorios de pestañeo consciente y pausas inteligentes.

Pensada para personas que trabajan +8 horas frente a la pantalla.

## Funcionalidades

### Regla 20-20-20
Cada 20 minutos te recuerda mirar algo a 6 metros de distancia durante 20 segundos y pestañear 5-10 veces lentamente. Previene fatiga visual digital, sequedad ocular y dolor de cabeza.

### Pausas inteligentes
- **Pausa corta** (cada 1 hora): 5 minutos para levantarte, estirarte, tomar agua.
- **Pausa larga** (cada 3 horas): 15 minutos para alejarte de la pantalla.
- Todos los intervalos y duraciones son configurables.

### Dos modos de notificación

| Modo | Comportamiento |
|------|---------------|
| **Normal** | Overlay sutil en la esquina de la pestaña activa + notificación persistente del navegador |
| **Estricto** | Ventana dedicada full-screen con fondo oscuro, countdown circular y frases de bienestar |

Si el overlay no puede inyectarse (páginas restringidas como `chrome://`), se abre automáticamente la ventana full-screen como fallback.

### Popup
Click en el ícono de la extensión para ver:
- Countdown al próximo descanso
- Estado actual (activo, pausado, en break)
- Estadísticas rápidas del día
- Botón pausar/reanudar (conserva el tiempo restante)
- Toggle de modo estricto
- Próximos descansos programados
- Frase de bienestar aleatoria

### Configuración
Página completa de opciones con:
- Intervalos y duraciones de cada tipo de descanso
- Tipo de notificación (overlay, nativa, ambas)
- Modo estricto on/off
- Sonido on/off con control de volumen
- Horario activo (días y horas configurables)
- Pausa automática en fullscreen (videos, presentaciones)
- Modo minimalista

### Estadísticas
- Descansos completados y saltados hoy
- Porcentaje de cumplimiento
- Racha de días consecutivos
- Gráfico de barras de los últimos 7 días
- Desglose por tipo (visuales, cortas, largas)
- Contador de snoozes usados

### Extras
- **Snooze**: posponer cualquier descanso 5 minutos
- **Frases de bienestar**: mensajes motivacionales en cada descanso
- **Sonido sutil**: chime de dos notas generado con Web Audio API
- **Detección fullscreen**: no interrumpe durante videos o presentaciones
- **Persistencia**: toda la configuración y estadísticas se guardan localmente

## Instalación

1. Descargá o cloná este repositorio
2. Abrí Chrome y navegá a `chrome://extensions/`
3. Activá **Modo de desarrollador** (switch arriba a la derecha)
4. Click en **Cargar descomprimida**
5. Seleccioná la carpeta del proyecto
6. La extensión aparece en la barra de herramientas con un ícono de ojo verde

## Estructura

```
eye-guard-extension/
  manifest.json            Manifest V3
  background/
    service-worker.js      Temporizadores, lógica de breaks, alarms API
  break/
    break.html/js/css      Pantalla de descanso full-screen (modo estricto)
  content/
    content-script.js      Content script (legacy, overlay via message)
    overlay.css            Estilos del overlay inyectado en páginas
  popup/
    popup.html/js/css      Panel del popup de la extensión
  options/
    options.html/js/css    Página de configuración
    stats.js               Módulo de estadísticas y gráfico
  shared/
    constants.js           Constantes, tipos de break, config por defecto
    storage.js             Utilidades de chrome.storage.local
  css/
    tokens.css             Design tokens (colores, tipografía, espaciado)
    foundation.css         Reset, utilidades CSS
    components.css         Componentes reutilizables (botones, cards, inputs)
  icons/
    icon-16/48/128.png     Íconos de la extensión
```

## Permisos

| Permiso | Uso |
|---------|-----|
| `alarms` | Temporizadores para descansos (20-20-20, pausas cortas, pausas largas) |
| `storage` | Guardar configuración, estadísticas y estado de sesión |
| `notifications` | Notificaciones nativas del navegador |
| `activeTab` | Inyectar overlay en la pestaña activa |
| `scripting` | Ejecutar scripts para mostrar/ocultar overlay |

No accede a historial, URLs, cookies, clipboard ni datos personales.

## Tecnología

- Chrome Extension Manifest V3
- HTML/CSS/JS vanilla (sin frameworks ni dependencias)
- Web Audio API para sonido (sin archivos de audio)
- chrome.storage.local para persistencia
- chrome.alarms para temporizadores precisos
- chrome.scripting para inyección directa (sin message passing)
- chrome.windows para ventana de break full-screen

## Licencia

MIT
