import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { props, readTextFile, run, theme } from "herdr";

const nvim = path => run("pane.split", { direction: "right", argv: ["nvim", "--", path] });

export default class MarkdownView extends View {
  init(_props, cx) {
    const { file, machine } = props() ?? {};
    this.file = file;
    this.machine = machine ?? null;
    this.message = file ? "Loading…" : "No file";
    if (!file) return;
    cx.spawn(async cx => {
      try {
        const text = await readTextFile(file, { on: this.machine });
        if (text === null) this.message = "This file is no longer available";
        // Without the fence, front matter renders as a heading.
        else this.text = text.replace(/^---\r?\n([\s\S]*?\r?\n)---(?:\r?\n|$)/, "```yaml\n$1```\n\n");
      } catch (error) {
        this.message = `Cannot read this file: ${error?.message ?? error}`;
      }
      cx.notify();
    });
  }

  openLink(url, cx) {
    if (/^(https?|mailto):/i.test(url)) return cx.open_url(url);
    const target = decodeURIComponent(url.split("#")[0]);
    // The renderer cannot scroll to a heading, and other schemes are not files.
    if (!target || /^[a-z][a-z\d+.-]*:/i.test(target)) return;
    const path = target.startsWith("/") ? target : this.file.replace(/[^/]*$/, "") + target;
    if (/\.(md|markdown)$/i.test(path)) {
      run("pane.split", { direction: "right", mod: "markdown-view", props: { file: path, machine: this.machine } });
    } else nvim(path);
  }

  render() {
    const t = theme();
    return v_flex().id("markdown-view").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(14)
      .child(h_flex().h(32).flex_none().px(14).gap(12).items_center().border_b(1).border_color(t.border).text_size(12)
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(this.file ?? ""))
        .when(Boolean(this.file), el => el.child(div().id("markdown-nvim").flex_none().px(6).py(2).rounded(4)
          .cursor_pointer().hover(s => s.bg(t.hover)).on_click(() => nvim(this.file)).child("Open in nvim"))))
      .child(typeof this.text === "string"
        // Herdr's bundled Geist font draws no bold or italic.
        ? div().flex_1().min_h(0).px(20).py(14).font_family(".SystemUIFont").child(TextView.markdown("markdown-body", this.text)
          .selectable(true).scrollable(true).on_link_click((url, cx) => this.openLink(url, cx)))
        : div().p(14).text_color(t.dim).child(this.message));
  }
}
