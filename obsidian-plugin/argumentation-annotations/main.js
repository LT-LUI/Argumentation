const {
  Plugin,
  MarkdownView,
  Notice,
  SuggestModal,
  Modal,
  Setting,
  parseYaml,
} = require("obsidian")

const presets = {
  highlight: ["argument", "evidence", "important", "unimportant", "definition"],
  inline: ["comment", "note", "question"],
  callout: ["argument", "rhetoric", "commentary"],
}
const title = (label) => label.charAt(0).toUpperCase() + label.slice(1).replace(/[-_]/g, " ")
const frameworks = {
  Standard_form: ["1. **Premise 1:** ", "2. **Premise 2:** ", "**Conclusion:** "],
  Toulmin_model: [
    "**Claim:** ",
    "**Grounds:** ",
    "**Warrant:** ",
    "**Backing:** ",
    "**Qualifier:** ",
    "**Rebuttal:** ",
  ],
  AIF: ["**Premises:** ", "**Inference:** ", "**Conclusion:** "],
  Walton_scheme: ["**Scheme:** ", "**Premises:** ", "**Conclusion:** ", "**Critical questions:** "],
}

// Ignore examples in Markdown code when discovering labels and IDs. Preserve offsets.
function searchable(source) {
  return source.replace(
    /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[\t ]*$|(`+)[^\n]*?\2/gm,
    (match) => match.replace(/[^\n]/g, " "),
  )
}
function allArgs(source) {
  const found = new Set()
  const pattern = /(?:\{Argument:|<highlight:argument:|\[!argument\|)([\w.-]+)(?=[}>:])/gi
  for (const match of source.matchAll(pattern)) found.add(match[1])
  return [...found]
}
function currentArg(source, offset) {
  const active = new Set()
  for (const m of source
    .slice(0, offset)
    .matchAll(/(?:\{(\/?)Argument:([\w.-]+)\}|<(\/?)highlight:argument:([\w.-]+)>)/gi)) {
    const id = m[2] ?? m[4]
    if (m[1] || m[3]) active.delete(id)
    else active.add(id)
  }
  return [...active].pop()
}
class Choice extends SuggestModal {
  constructor(app, prompt, options, choose) {
    super(app)
    this.options = options
    this.choose = choose
    this.setPlaceholder(prompt)
  }
  getSuggestions(query) {
    return this.options.filter((x) => x.name.toLowerCase().includes(query.toLowerCase()))
  }
  renderSuggestion(item, el) {
    el.setText(item.name)
  }
  onChooseSuggestion(item) {
    this.choose(item.value)
  }
}
class Input extends Modal {
  constructor(app, caption, check, done) {
    super(app)
    this.caption = caption
    this.check = check
    this.done = done
  }
  onOpen() {
    this.setTitle(this.caption)
    const input = this.contentEl.createEl("input", { type: "text" })
    input.setAttribute("aria-label", this.caption)
    const save = () => {
      const value = input.value.trim()
      const error = this.check(value)
      if (error) return new Notice(error)
      this.close()
      this.done(value)
    }
    new Setting(this.contentEl).addButton((b) => b.setButtonText("Insert").setCta().onClick(save))
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault()
        save()
      }
    })
    input.focus()
  }
  onClose() {
    this.contentEl.empty()
  }
}

module.exports = class AnnotationPlugin extends Plugin {
  async onload() {
    this.labels = (await this.loadData()) || {}
    this.addRibbonIcon("highlighter", "Annotate selection", () => this.start())
    this.addCommand({
      id: "annotate",
      name: "Annotate selection",
      editorCallback: () => this.start(),
    })
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, view) => {
        for (const category of Object.keys(presets)) {
          menu.addItem((item) =>
            item
              .setTitle(title(category) + "…")
              .setSection("argumentation")
              .onClick(() => this.start(category, view)),
          )
        }
      }),
    )
  }
  pick(prompt, options, choose) {
    new Choice(
      this.app,
      prompt,
      options.map((value) => (typeof value === "string" ? { name: title(value), value } : value)),
      choose,
    ).open()
  }
  input(prompt, check, done) {
    new Input(this.app, prompt, check, done).open()
  }
  start(category, supplied) {
    const view = supplied || this.app.workspace.getActiveViewOfType(MarkdownView)
    if (!view?.file || !view.editor) return new Notice("Open a Markdown note in editing mode.")
    const { editor, file } = view
    const source = editor.getValue()
    const fm = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source)
    let classes
    try {
      classes = fm && parseYaml(fm[1])?.cssclasses
    } catch {
      return new Notice("Check the YAML properties at the top of this note.")
    }
    if (![classes].flat().includes("annotated-transcript")) {
      return this.pick(
        "Enable the annotated reader for this note?",
        ["enable", "cancel"],
        async (answer) => {
          if (answer !== "enable") return
          await this.app.fileManager.processFrontMatter(file, (metadata) => {
            metadata.cssclasses = [
              ...new Set([metadata.cssclasses || []].flat().concat("annotated-transcript")),
            ]
          })
          new Notice("Reader enabled. Select a passage and choose an annotation.")
        },
      )
    }
    const from = editor.getCursor("from"),
      to = editor.getCursor("to")
    const selected = editor.getRange(from, to)
    const scanned = searchable(source)
    const unchanged = () => {
      if (view.file === file && editor.getValue() === source) return true
      new Notice("The note changed. Select the passage again.")
      return false
    }
    const pickId = (done) => {
      const active = currentArg(scanned, editor.posToOffset(from))
      const ids = [...new Set([active, ...allArgs(scanned)].filter(Boolean))]
      this.pick(
        "Choose an argument",
        [...ids.map((value) => ({ name: value, value })), { name: "New argument…", value: null }],
        (id) => {
          if (id) return done(id)
          this.input(
            "New argument ID",
            (value) =>
              !/^[\w.-]+$/.test(value)
                ? "Use letters, digits, dots, underscores or hyphens."
                : ids.includes(value)
                  ? "This argument already exists."
                  : "",
            done,
          )
        },
      )
    }
    const insert = (kind, label) => {
      if (kind === "highlight") {
        if (!selected) return new Notice("Select the words to highlight first.")
        const wrap = (id) => {
          if (!unchanged()) return
          const tag = "highlight:" + label + (id ? ":" + id : "")
          editor.replaceRange("<" + tag + ">" + selected + "</" + tag + ">", from, to)
        }
        if (label === "argument") return pickId(wrap)
        return wrap()
      }
      if (kind === "inline") {
        return this.input(
          "Add " + label,
          (value) => (value ? "" : "Enter some text."),
          (value) => {
            if (!unchanged()) return
            const safe = value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            editor.replaceRange("<inline:" + label + ">" + safe + "</inline:" + label + ">", to)
          },
        )
      }
      const append = (header, body) => {
        if (!unchanged()) return
        const end = editor.offsetToPos(source.length)
        editor.replaceRange(
          "\n\n> " + header + "\n" + body.map((line) => "> " + line).join("\n") + "\n",
          end,
        )
        editor.setCursor({ line: end.line + 3, ch: 2 + body[0].length })
        editor.focus()
      }
      if (label !== "argument") return append("[!annotation|" + label + "] " + title(label), [""])
      pickId((id) =>
        this.pick("Framework for " + id, Object.keys(frameworks), (framework) => {
          const header = "[!argument|" + id + ":" + framework + "]"
          const existing = scanned
            .split("\n")
            .findIndex((line) => line.trimStart().startsWith("> " + header))
          if (existing >= 0) {
            if (!unchanged()) return
            const pos = { line: existing, ch: 0 }
            editor.setCursor(pos)
            editor.scrollIntoView({ from: pos, to: pos }, true)
            editor.focus()
          } else append(header + " " + title(framework) + " · " + id, frameworks[framework])
        }),
      )
    }
    const chooseLabel = (kind) => {
      const discovered = new Set([...presets[kind], ...(this.labels[kind] || [])])
      for (const m of scanned.matchAll(
        /<(highlight|inline):([\p{L}\p{N}_-]+)(?=[:>])|\[!annotation\|([\p{L}\p{N}_-]+)\]/giu,
      )) {
        if ((m[1]?.toLowerCase() || "callout") === kind)
          discovered.add((m[2] || m[3]).toLowerCase())
      }
      this.pick(
        title(kind) + " label",
        [...discovered, { name: "New label…", value: null }],
        (selectedLabel) => {
          if (selectedLabel) return insert(kind, selectedLabel)
          this.input(
            "New " + kind + " label",
            (value) =>
              /^[\p{L}\p{N}_ -]+$/u.test(value)
                ? ""
                : "Use letters, digits, spaces, hyphens or underscores.",
            async (value) => {
              const label = value.toLowerCase().replace(/\s+/g, "-")
              this.labels[kind] = [...new Set([...(this.labels[kind] || []), label])]
              await this.saveData(this.labels)
              insert(kind, label)
            },
          )
        },
      )
    }
    if (category) chooseLabel(category)
    else this.pick("Annotate selection", Object.keys(presets), chooseLabel)
  }
}
