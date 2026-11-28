# Argumentation annotations

## Install the Quartz update

This patch targets the merged v5 branch of LT-LUI/Argumentation at 170bedb. It builds on the annotated transcript reader and includes the Obsidian plugin source. Download and extract this ZIP. From the Quartz repository root, using the actual location of the extracted patch, run:

    git apply --check /path/to/quartz-annotation-labels.patch && git apply /path/to/quartz-annotation-labels.patch
    npx quartz build --serve

Open ha-opening on your local site. Check the result before publishing through your usual v5 workflow. For an unmodified applied patch, use git apply -R --check followed by git apply -R with the same patch path to remove it.

## Install the Obsidian plugin

In the vault you use to edit the Quartz Markdown, copy the extracted argumentation-annotations folder into .obsidian/plugins/ (create plugins if needed). The manifest must be directly inside .obsidian/plugins/argumentation-annotations/. In Obsidian, open Settings → Community plugins, enable community plugins if prompted, reload the list, and enable Argumentation Annotations. This is a local plugin with no build step. If your vault uses a custom configuration folder, use it in place of .obsidian.

## Annotate

In an editable Markdown note, select text and use the highlighter ribbon button, the Annotate selection command, or the editor context menu. The context menu goes directly to Highlight, Inline or Callout. Each opens a searchable picker. On a new note, choose Enable when prompted to add annotated-transcript to its cssclasses property, then select your first passage. Existing annotated pages already have this property.

* Highlight wraps the selected source text. Argument additionally offers existing IDs or New argument. A passage can have multiple labels.
* Inline inserts a short note after the selection, or at the cursor. Readers see a button after enabling that label.
* Callout appends an analysis block at the end of the note. Argument prompts for an ID and framework, and jumps to an existing block when available. Available templates include Standard form, Toulmin, AIF and Walton.
* New label accepts letters and numbers (including Chinese characters), hyphens, underscores and spaces. Spaces become hyphens. Labels are remembered per category in this vault.
* The plugin inserts visible Markdown source markers. Use the Quartz preview to see the reader controls.

## Markup example

    <highlight:argument:A1>Model A has a lower <highlight:economic>purchase price</highlight:argument:A1> per unit</highlight:economic>.<inline:reminder>Check whether this includes tax.</inline:reminder>

    > [!argument|A1:Standard_form] Standard form · A1
    > 1. **Premise:** ...
    > 2. **Conclusion:** ...

    > [!annotation|historical-context] Historical context
    > Background for this comparison.

Use inline notes within a paragraph. Give crossing highlights of the same label distinct IDs to distinguish their boundaries. Existing brace-style highlights, comment/note elements and framework callouts are supported.

## Reader and browser editing

The transcript opens with annotations hidden. Click Show annotations, then enable labels independently. Pick highlight colours using their swatches. Reset colours restores the displayed labels’ defaults. Colour preferences are per browser and site. Select an argument to view its frameworks. Edit on GitHub opens this article’s Markdown on v5 in the GitHub editor, using the contributor’s GitHub account. Commits or merged proposals on v5 follow the existing Pages deployment workflow.
