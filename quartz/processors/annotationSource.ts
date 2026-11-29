import type { Root, RootContent } from "mdast"
import { parse } from "yaml"

// Keep a list within the inline wrapper. Native block lists would terminate
// the surrounding paragraph and expose part of the contributor's comment.
function inlineList(body: string): string | undefined {
  const lines = body.trim().split(/\r?\n/)
  if (!lines.some((line) => /^\s*-\s+\S/.test(line))) return
  const parts: string[] = []
  let items: string[] = []
  function finishList() {
    if (!items.length) return
    parts.push(
      '<span role="list" class="ar-inline-list">' +
        items.map((item) => '<span role="listitem">' + item + "</span>").join("") +
        "</span>",
    )
    items = []
  }
  for (const line of lines) {
    const bullet = /^\s*-\s+(.+)$/.exec(line)
    if (bullet) items.push(bullet[1].trim())
    else if (items.length && /^\s+\S/.test(line)) items[items.length - 1] += " " + line.trim()
    else {
      finishList()
      if (line.trim()) parts.push(line.trim())
    }
  }
  finishList()
  return parts.join(" ")
}

// Convert author-facing angle markers before Markdown interprets them as URI autolinks.
// Use Markdown's own source ranges to leave code, math and link destinations verbatim.
export function annotationSource(source: string, tree: Root): string {
  if (!/<\/?(?:inline|highlight):/i.test(source)) return source
  const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source)
  if (!header) return source
  const classes = parse(header[1])?.cssclasses
  if (![classes].flat().includes("annotated-transcript")) return source
  const allowed: [number, number][] = []
  function collect(node: RootContent | Root) {
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (
      start !== undefined &&
      end !== undefined &&
      (node.type === "text" ||
        (node.type === "link" && /^<(highlight|inline):/i.test(source.slice(start, end))))
    ) {
      allowed.push([start, end])
    } else if ("children" in node) node.children.forEach(collect)
  }
  collect(tree)
  const tag = /<(\/?)(highlight|inline):([\p{L}\p{N}_-]+)(?::([\w.-]+))?>/giu
  let range = 0
  const edits: { start: number; end: number; text: string }[] = []
  let open: { label: string; end: number; edit: number } | undefined
  for (const match of source.matchAll(tag)) {
    const [raw, close, category, name, id] = match
    const index = match.index!
    const label = name.toLowerCase()
    while (range < allowed.length && allowed[range][1] <= index) range++
    if (!allowed[range] || allowed[range][0] > index || allowed[range][1] < index + raw.length)
      continue
    let boundary = index
    while (boundary > 0 && source[boundary - 1] === "\\") boundary--
    if ((index - boundary) % 2) continue
    if (category.toLowerCase() === "inline") {
      if (id) continue
      if (!close) {
        edits.push({
          start: index,
          end: index + raw.length,
          text: '<span data-ar-inline="' + label + '">',
        })
        open = { label, end: index + raw.length, edit: edits.length - 1 }
      } else {
        if (open?.label === label) {
          // Preserve any already-normalized annotation markers in the body.
          let inner = "",
            last = open.end
          for (const edit of edits.slice(open.edit + 1)) {
            inner += source.slice(last, edit.start) + edit.text
            last = edit.end
          }
          const list = inlineList(inner + source.slice(last, index))
          if (list !== undefined) {
            edits.splice(open.edit + 1)
            edits.push({ start: open.end, end: index, text: list })
          }
        }
        edits.push({ start: index, end: index + raw.length, text: "</span>" })
        open = undefined
      }
    } else {
      edits.push({
        start: index,
        end: index + raw.length,
        text: "{" + close + "highlight:" + label + (id ? ":" + id : "") + "}",
      })
    }
  }
  let normalized = "",
    last = 0
  for (const edit of edits) {
    normalized += source.slice(last, edit.start) + edit.text
    last = edit.end
  }
  return normalized + source.slice(last)
}
