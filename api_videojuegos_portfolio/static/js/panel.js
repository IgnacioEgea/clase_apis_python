(() => {
  const NUMBER = new Intl.NumberFormat("es-ES");
  const tiles = document.getElementById("kpi-tiles");
  const range = document.getElementById("kpi-range");
  const errorBox = document.getElementById("kpi-error");
  const exportLink = document.getElementById("export-csv");
  const periodButtons = [...document.querySelectorAll("[data-days]")];
  let requestVersion = 0;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function formatDuration(seconds) {
    if (!seconds) return "—";
    const minutes = Math.floor(seconds / 60);
    return minutes ? `${minutes}:${String(seconds % 60).padStart(2, "0")} min` : `${seconds} s`;
  }

  function formatDay(iso, withYear = false) {
    const [year, month, day] = iso.split("-");
    return withYear ? `${day}/${month}/${year}` : `${day}/${month}`;
  }

  // Variación frente al periodo anterior de la misma duración.
  function delta(current, previous, suffix = "%") {
    if (!previous && !current) return { text: "sin cambios", tone: "neutral" };
    if (!previous) return { text: "nuevo", tone: "up" };
    const change = suffix === "pp" ? current - previous : ((current - previous) / previous) * 100;
    const rounded = Math.round(change * 10) / 10;
    if (Math.abs(rounded) < 0.1) return { text: "sin cambios", tone: "neutral" };
    const sign = rounded > 0 ? "▲ +" : "▼ ";
    return {
      text: `${sign}${NUMBER.format(rounded)}${suffix === "pp" ? " pp" : " %"}`,
      tone: rounded > 0 ? "up" : "down",
    };
  }

  function renderTiles(data) {
    const now = data.kpi;
    const before = data.kpi_anterior;
    const items = [
      ["Visitantes", NUMBER.format(now.visitantes), delta(now.visitantes, before.visitantes), "Personas distintas por día, sumadas."],
      ["Visitas", NUMBER.format(now.visitas), delta(now.visitas, before.visitas), "Páginas cargadas."],
      ["Interactúan", `${NUMBER.format(now.interaccion)} %`, delta(now.interaccion, before.interaccion, "pp"), "Visitantes que hicieron algo más que entrar."],
      ["Acciones por visitante", NUMBER.format(now.interacciones_por_visitante), delta(now.interacciones_por_visitante, before.interacciones_por_visitante), "Búsquedas, filtros, fichas…"],
      ["Tiempo en la web", formatDuration(now.duracion_mediana), null, "Mediana por visita."],
      ["Fichas abiertas", NUMBER.format(now.fichas), delta(now.fichas, before.fichas), "Juegos consultados."],
    ];
    tiles.replaceChildren(...items.map(([label, value, change, help]) => {
      const tile = el("article", "kpi-tile");
      tile.append(el("span", "kpi-tile-label", label), el("strong", "kpi-tile-value", value));
      if (change) {
        const badge = el("span", `kpi-delta kpi-delta-${change.tone}`, change.text);
        badge.title = "Frente al periodo anterior de la misma duración";
        tile.append(badge);
      }
      tile.append(el("span", "kpi-tile-help", help));
      return tile;
    }));
  }

  function renderTrend(series) {
    const container = document.getElementById("trend-chart");
    const table = document.getElementById("trend-table");
    // Se dibuja al ancho real del contenedor para que el texto no encoja en el móvil.
    const width = Math.max(300, Math.round(container.clientWidth || 900));
    const height = width < 600 ? 220 : 260;
    const pad = { top: 16, right: 16, bottom: 28, left: 40 };
    const max = Math.max(1, ...series.map((d) => Math.max(d.visitantes, d.visitas)));
    const niceMax = Math.ceil(max / 5) * 5 || 5;
    const x = (i) => pad.left + (series.length === 1 ? 0 : (i / (series.length - 1)) * (width - pad.left - pad.right));
    const y = (v) => pad.top + (1 - v / niceMax) * (height - pad.top - pad.bottom);
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Visitantes y visitas por día");

    for (let step = 0; step <= 4; step += 1) {
      const value = (niceMax / 4) * step;
      const line = document.createElementNS(ns, "line");
      line.setAttribute("x1", pad.left); line.setAttribute("x2", width - pad.right);
      line.setAttribute("y1", y(value)); line.setAttribute("y2", y(value));
      line.setAttribute("class", step === 0 ? "axis-base" : "axis-grid");
      const label = document.createElementNS(ns, "text");
      label.setAttribute("x", pad.left - 8); label.setAttribute("y", y(value) + 4);
      label.setAttribute("text-anchor", "end"); label.setAttribute("class", "axis-label");
      label.textContent = NUMBER.format(Math.round(value));
      svg.append(line, label);
    }
    const tickEvery = Math.max(1, Math.ceil(series.length / (width < 600 ? 4 : 8)));
    series.forEach((d, i) => {
      const isLast = i === series.length - 1;
      // Se salta una marca que quedaría pegada a la del último día.
      if ((i % tickEvery && !isLast) || (!isLast && series.length - 1 - i < tickEvery / 2)) return;
      const label = document.createElementNS(ns, "text");
      label.setAttribute("x", x(i)); label.setAttribute("y", height - 8);
      label.setAttribute("text-anchor", i === 0 ? "start" : i === series.length - 1 ? "end" : "middle");
      label.setAttribute("class", "axis-label");
      label.textContent = formatDay(d.dia);
      svg.append(label);
    });
    [["visitas", "series-2"], ["visitantes", "series-1"]].forEach(([key, cls]) => {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", series.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d[key])}`).join(" "));
      path.setAttribute("class", `trend-line ${cls}`);
      svg.append(path);
    });

    // Capa de hover: línea vertical y tooltip con los dos valores del día.
    const cursor = document.createElementNS(ns, "line");
    cursor.setAttribute("class", "trend-cursor"); cursor.setAttribute("y1", pad.top);
    cursor.setAttribute("y2", height - pad.bottom); cursor.style.display = "none";
    const dots = ["series-1", "series-2"].map((cls) => {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("r", 5); dot.setAttribute("class", `trend-dot ${cls}`);
      dot.style.display = "none";
      return dot;
    });
    const hit = document.createElementNS(ns, "rect");
    hit.setAttribute("x", pad.left); hit.setAttribute("y", 0);
    hit.setAttribute("width", width - pad.left - pad.right); hit.setAttribute("height", height);
    hit.setAttribute("fill", "transparent");
    svg.append(cursor, ...dots, hit);

    const tooltip = el("div", "kpi-tooltip");
    tooltip.hidden = true;
    hit.addEventListener("pointermove", (event) => {
      const box = svg.getBoundingClientRect();
      const px = ((event.clientX - box.left) / box.width) * width;
      const index = Math.max(0, Math.min(series.length - 1,
        Math.round(((px - pad.left) / (width - pad.left - pad.right)) * (series.length - 1))));
      const d = series[index];
      cursor.setAttribute("x1", x(index)); cursor.setAttribute("x2", x(index));
      cursor.style.display = "";
      dots[0].setAttribute("cx", x(index)); dots[0].setAttribute("cy", y(d.visitantes));
      dots[1].setAttribute("cx", x(index)); dots[1].setAttribute("cy", y(d.visitas));
      dots.forEach((dot) => { dot.style.display = ""; });
      tooltip.replaceChildren(
        el("strong", "", formatDay(d.dia, true)),
        el("span", "", `Visitantes: ${NUMBER.format(d.visitantes)}`),
        el("span", "", `Visitas: ${NUMBER.format(d.visitas)}`)
      );
      tooltip.hidden = false;
      const left = (x(index) / width) * box.width;
      tooltip.style.left = `${Math.min(box.width - 150, Math.max(0, left + 12))}px`;
    });
    hit.addEventListener("pointerleave", () => {
      tooltip.hidden = true;
      cursor.style.display = "none";
      dots.forEach((dot) => { dot.style.display = "none"; });
    });
    container.replaceChildren(svg, tooltip);

    const tableNode = el("table", "doc-table");
    const head = el("tr");
    ["Día", "Visitantes", "Visitas"].forEach((t) => head.append(el("th", "", t)));
    tableNode.append(el("thead"));
    tableNode.tHead.append(head);
    const body = el("tbody");
    [...series].reverse().forEach((d) => {
      const row = el("tr");
      row.append(el("td", "", formatDay(d.dia, true)), el("td", "", NUMBER.format(d.visitantes)), el("td", "", NUMBER.format(d.visitas)));
      body.append(row);
    });
    tableNode.append(body);
    table.replaceChildren(tableNode);
  }

  // Lista de barras horizontales: nombre, barra proporcional y valor.
  function renderBars(id, rows, { percentOf = null, empty = "Sin datos en este periodo." } = {}) {
    const container = document.getElementById(id);
    if (!rows.length || rows.every((row) => !row.total)) {
      container.replaceChildren(el("p", "kpi-empty", empty));
      return;
    }
    const max = Math.max(...rows.map((row) => row.total));
    const list = el("ol", "kpi-bars");
    rows.forEach((row) => {
      const item = el("li", "kpi-bar-row");
      const share = percentOf ? ` · ${Math.round((row.total / percentOf) * 100)} %` : "";
      item.title = `${row.nombre}: ${NUMBER.format(row.total)}${share}`;
      const name = el("span", "kpi-bar-name", row.nombre);
      const track = el("span", "kpi-bar-track");
      const bar = el("span", "kpi-bar-fill");
      bar.style.width = `${Math.max(2, (row.total / max) * 100)}%`;
      track.append(bar);
      item.append(name, track, el("span", "kpi-bar-value", `${NUMBER.format(row.total)}${share}`));
      list.append(item);
    });
    container.replaceChildren(list);
  }

  function renderHours(hours) {
    const container = document.getElementById("hours");
    const max = Math.max(...hours.map((h) => h.total));
    if (!max) {
      container.replaceChildren(el("p", "kpi-empty", "Sin datos en este periodo."));
      return;
    }
    const columns = el("div", "kpi-hour-columns");
    hours.forEach((h) => {
      const column = el("span", "kpi-hour");
      column.title = `${String(h.hora).padStart(2, "0")}:00 · ${NUMBER.format(h.total)} visitas`;
      const bar = el("span", "kpi-hour-fill");
      bar.style.height = `${h.total ? Math.max(4, (h.total / max) * 100) : 0}%`;
      column.append(bar);
      columns.append(column);
    });
    const axis = el("div", "kpi-hour-axis");
    ["0 h", "6 h", "12 h", "18 h", "23 h"].forEach((t) => axis.append(el("span", "", t)));
    container.replaceChildren(columns, axis);
  }

  async function load(days) {
    const version = ++requestVersion;
    periodButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(Number(button.dataset.days) === days));
    });
    exportLink.href = `/api/panel/eventos.csv?dias=${days}`;
    range.textContent = "Cargando…";
    errorBox.hidden = true;
    try {
      const response = await fetch(`/api/panel/resumen?dias=${days}`, { cache: "no-store" });
      if (response.status === 401) {
        window.location.reload();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudieron cargar los datos.");
      if (version !== requestVersion) return;
      range.textContent = `Del ${formatDay(data.periodo.desde, true)} al ${formatDay(data.periodo.hasta, true)} · comparado con los ${days} días anteriores`;
      renderTiles(data);
      lastSeries = data.serie;
      renderTrend(data.serie);
      renderBars("features", data.funciones);
      const entered = data.embudo[0].total;
      renderBars("funnel", data.embudo.map((step) => ({ nombre: step.paso, total: step.total })), { percentOf: entered || null });
      renderBars("top-ficha", data.tops.ficha);
      renderBars("top-busqueda", data.tops.busqueda);
      renderBars("top-coleccion", data.tops.coleccion);
      renderBars("top-filtro", data.tops.filtro);
      renderBars("top-docs_probar", data.tops.docs_probar);
      const visits = data.kpi.visitas;
      renderBars("pages", data.paginas.map((row) => ({ ...row, nombre: { inicio: "Inicio", "modo-oscuro": "Modo oscuro", docs: "Documentación API" }[row.nombre] || row.nombre || "Otra" })), { percentOf: visits || null });
      renderBars("sources", data.origenes.map((row) => ({ ...row, nombre: { directo: "Directo / sin referencia", interno: "Desde la propia web" }[row.nombre] || row.nombre })), { percentOf: visits || null });
      renderBars("devices", data.dispositivos.map((row) => ({ ...row, nombre: row.nombre.charAt(0).toUpperCase() + row.nombre.slice(1) })), { percentOf: visits || null });
      renderHours(data.horas);
    } catch (error) {
      if (version !== requestVersion) return;
      errorBox.textContent = error.message || "No se pudieron cargar los datos.";
      errorBox.hidden = false;
      range.textContent = "";
    }
  }

  periodButtons.forEach((button) => {
    button.addEventListener("click", () => load(Number(button.dataset.days)));
  });
  let lastSeries = null;
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (lastSeries) renderTrend(lastSeries); }, 150);
  });
  load(30);
})();
