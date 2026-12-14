// The Markdown remains the source of truth. Each visit starts in transcript-only mode.
;(() => {
  if (window.argumentReaderInstalled) return
  window.argumentReaderInstalled = true
  const defaults = new Map(
    Object.entries({
      argument: "#ab88dc",
      evidence: "#79a5db",
      important: "#ecc359",
      unimportant: "#b0b1b6",
      definition: "#59b5a6",
    }),
  )
  const pretty = (key) => key.charAt(0).toUpperCase() + key.slice(1).replace(/[-_]/g, " ")
  const preference = (label) => "quartz-annotation-color:" + label
  function defaultColor(key) {
    const palette = ["#94c77b", "#df927a", "#cb8bb8", "#76b4d0", "#c4ad69"]
    const hash = Array.from(key).reduce((sum, char) => sum + char.codePointAt(0), 0)
    return defaults.get(key) || palette[hash % palette.length]
  }

  function setup() {
    const article = document.querySelector(".center article.annotated-transcript")
    if (!article || article.querySelector(".ar-controls")) return
    const parts = [...article.querySelectorAll("[data-kinds]")]
    const notes = [...article.querySelectorAll("comment, note, [data-ar-inline]")].filter(
      (note) => !note.closest(".callout"),
    )
    const inlineLabel = (note) => note.dataset.arInline || note.localName
    const cards = [...article.querySelectorAll(".callout")].filter(
      (card) => !card.parentElement.closest(".callout"),
    )
    const controls = document.createElement("details")
    controls.className = "ar-controls"
    const summary = document.createElement("summary")
    summary.textContent = "Show annotations"
    controls.append(summary)
    article.prepend(controls)

    const panel = document.createElement("aside")
    panel.className = "ar-panel"
    panel.setAttribute("aria-label", "Contributor’s analysis")
    panel.hidden = true
    const desktop = window.matchMedia("(min-width: 1200px)")
    function placePanel() {
      const right = document.querySelector("#quartz-body .sidebar.right")
      if (desktop.matches && right) right.prepend(panel)
      else article.after(panel)
    }
    placePanel()
    // Listen only for the lifetime of this page under Quartz SPA navigation.
    const onResize = () => {
      if (article.isConnected) placePanel()
      else desktop.removeEventListener("change", onResize)
    }
    desktop.addEventListener("change", onResize)
    window.addCleanup?.(() => desktop.removeEventListener("change", onResize))

    const argumentsById = new Map()
    const others = []
    const ids = (part) => (part.dataset.arguments || "").split(" ").filter(Boolean)
    for (const part of parts) {
      for (const id of ids(part)) argumentsById.set(id, [])
    }
    for (const card of cards) {
      const [, id, framework] =
        (card.dataset.calloutMetadata || "").match(/^([\w.-]+):([\w.-]+)$/) || []
      const entry = document.createElement("details")
      const title = document.createElement("summary")
      title.textContent =
        card.querySelector(".callout-title-inner")?.textContent.trim() || card.dataset.callout
      entry.append(title)
      // Move the rendered Markdown, including tables, links and nested callouts.
      for (const child of [...card.childNodes]) {
        if (!child.classList?.contains("callout-title")) entry.append(child)
      }
      card.remove()
      if (card.dataset.callout === "argument" && id) {
        if (!argumentsById.has(id)) argumentsById.set(id, [])
        argumentsById.get(id).push({ entry, framework })
      } else
        others.push({
          entry,
          label:
            card.dataset.callout === "annotation"
              ? card.dataset.calloutMetadata || "annotation"
              : card.dataset.callout,
        })
    }
    const filters = new Map()
    const colors = new Map()
    function group(name) {
      const section = document.createElement("fieldset")
      const legend = document.createElement("legend")
      legend.textContent = name
      section.append(legend)
      controls.append(section)
      return section
    }
    function checkbox(section, key, name) {
      const label = document.createElement("label")
      const field = document.createElement("input")
      field.type = "checkbox"
      label.append(field, document.createTextNode(" " + name))
      section.append(label)
      filters.set(key, field)
      field.addEventListener("change", update)
    }
    const kinds = new Set(parts.flatMap((part) => part.dataset.kinds.split(" ")))
    if (argumentsById.size) kinds.add("argument")
    if (kinds.size) {
      const section = group("Highlights")
      for (const key of kinds) {
        const row = document.createElement("span")
        section.append(row)
        checkbox(row, "highlight:" + key, pretty(key))
        const swatch = document.createElement("input")
        swatch.type = "color"
        swatch.dataset.label = key
        swatch.setAttribute("aria-label", pretty(key) + " highlight colour")
        let color = defaultColor(key)
        try {
          const stored = localStorage.getItem(preference(key))
          if (/^#[0-9a-f]{6}$/i.test(stored)) color = stored
        } catch {}
        colors.set(key, color)
        swatch.value = color
        swatch.addEventListener("input", () => {
          colors.set(key, swatch.value)
          try {
            localStorage.setItem(preference(key), swatch.value)
          } catch {}
          update()
        })
        row.append(swatch)
      }
      const reset = document.createElement("button")
      reset.type = "button"
      reset.textContent = "Reset colours"
      reset.addEventListener("click", () => {
        for (const swatch of section.querySelectorAll("input[type=color]")) {
          const key = swatch.dataset.label
          colors.set(key, defaultColor(key))
          swatch.value = defaultColor(key)
          try {
            localStorage.removeItem(preference(key))
          } catch {}
        }
        update()
      })
      section.append(reset)
    }
    if (notes.length) {
      const section = group("Inline")
      for (const key of new Set(notes.map(inlineLabel)))
        checkbox(section, "inline:" + key, pretty(key))
    }
    if (others.length) {
      const section = group("Callouts")
      for (const key of new Set(others.map((card) => card.label)))
        checkbox(section, "callout:" + key, pretty(key))
    }
    const source = article.querySelector("[data-ar-source]")?.dataset.arSource
    if (source) {
      const edit = document.createElement("a")
      edit.textContent = "Edit on GitHub"
      edit.href =
        "https://github.com/LT-LUI/Argumentation/edit/v5/content/" +
        source.split("/").map(encodeURIComponent).join("/")
      controls.append(edit)
    }
    const chooser = document.createElement("select")
    chooser.setAttribute("aria-label", "Select an argument")
    chooser.add(new Option("Select an argument", ""))
    for (const id of argumentsById.keys()) chooser.add(new Option(id, id))
    controls.append(chooser)
    chooser.addEventListener("change", () => selectArgument(chooser.value))

    for (const note of notes) {
      const marker = document.createElement("button")
      marker.type = "button"
      marker.className = "ar-note"
      marker.textContent = pretty(inlineLabel(note))
      marker.setAttribute("aria-expanded", "false")
      note.before(marker)
      marker.addEventListener("click", () => {
        marker.setAttribute("aria-expanded", String(note.classList.toggle("ar-open")))
      })
    }
    for (const part of parts.filter((part) => ids(part).length)) {
      const activate = () => {
        if (enabled("highlight:argument")) selectArgument(ids(part)[0])
      }
      part.addEventListener("click", activate)
      part.addEventListener("keydown", (event) => {
        if (event.target === part && ["Enter", " "].includes(event.key)) {
          event.preventDefault()
          activate()
        }
      })
    }
    function enabled(key) {
      return controls.open && filters.get(key)?.checked
    }
    function selectArgument(id) {
      chooser.value = id
      update()
      if (!desktop.matches && !panel.hidden) panel.scrollIntoView({ block: "start" })
    }
    function update() {
      article.classList.toggle("ar-argument", !!enabled("highlight:argument"))
      chooser.hidden = !enabled("highlight:argument")
      if (chooser.hidden) chooser.value = ""
      else if (!chooser.value && panel.hidden) {
        const first = [...argumentsById].find(([, cards]) => cards.length)
        if (first) chooser.value = first[0]
      }
      for (const part of parts) {
        const visible = part.dataset.kinds.split(" ").filter((key) => enabled("highlight:" + key))
        const bands = visible.map(
          (key) => "color-mix(in srgb, " + colors.get(key) + " 38%, transparent)",
        )
        part.style.backgroundColor = bands.length === 1 ? bands[0] : ""
        part.style.backgroundImage =
          bands.length > 1
            ? "linear-gradient(to bottom, " +
              bands
                .map(
                  (color, i) =>
                    color +
                    " " +
                    (100 * i) / bands.length +
                    "% " +
                    (100 * (i + 1)) / bands.length +
                    "%",
                )
                .join(", ") +
              ")"
            : ""
        const argumentIds = ids(part)
        part.classList.toggle("ar-selected", !!chooser.value && argumentIds.includes(chooser.value))
        if (enabled("highlight:argument") && argumentIds.length) {
          part.tabIndex = 0
          part.setAttribute("role", "button")
        } else {
          part.removeAttribute("role")
          part.removeAttribute("tabindex")
        }
        const labels = visible.map(pretty)
        if (enabled("highlight:argument")) labels.push(...argumentIds)
        if (labels.length) part.title = labels.join(" · ")
        else part.removeAttribute("title")
      }
      for (const note of notes) {
        const visible = !!enabled("inline:" + inlineLabel(note))
        note.previousElementSibling.hidden = !visible
        if (!visible) {
          note.classList.remove("ar-open")
          note.previousElementSibling.setAttribute("aria-expanded", "false")
        }
      }
      const cards = argumentsById.get(chooser.value) || []
      const entries = cards.map((card) => card.entry)
      entries.push(
        ...others.filter((card) => enabled("callout:" + card.label)).map((card) => card.entry),
      )
      if (panel.dataset.argument !== chooser.value) {
        const first =
          cards.find((card) => card.framework.toLowerCase() === "standard_form") || cards[0]
        for (const card of cards) card.entry.open = card === first
        panel.dataset.argument = chooser.value
      }
      panel.replaceChildren(...entries)
      panel.hidden = !entries.length
    }
    controls.addEventListener("toggle", update)
    update()
  }
  document.addEventListener("nav", setup)
  document.addEventListener("render", setup)
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup)
  else setup()
})()
