import type { Root, RootContent } from "mdast"
import { parse } from "yaml"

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
  return source.replace(tag, (raw, close, category, label, id, index) => {
    while (range < allowed.length && allowed[range][1] <= index) range++
    if (!allowed[range] || allowed[range][0] > index || allowed[range][1] < index + raw.length)
      return raw
    let boundary = index
    while (boundary > 0 && source[boundary - 1] === "\\") boundary--
    if ((index - boundary) % 2) return raw
    label = label.toLowerCase()
    if (category.toLowerCase() === "inline") {
      if (id) return raw
      return close ? "</span>" : '<span data-ar-inline="' + label + '">'
    }
    return "{" + close + "highlight:" + label + (id ? ":" + id : "") + "}"
  })
}
