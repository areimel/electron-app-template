import type { MouseEvent, ReactNode } from "react";
import { WIDGETS } from "../../shared/widgets";
import { IconButton } from "../components/common/IconButton";
import { cx } from "../utils/cx";
import { useWidgetContext } from "./useWidgetSelf";

interface Props {
  /** The name in the strip; defaults to the widget's name in WIDGETS. */
  title?: string;
  children: ReactNode;
  /** A quiet line under the body, set off by a hairline. */
  footer?: ReactNode;
}

const showMenu = () => { window.app.invoke("widgets:show-menu").catch((e: unknown) => console.error("Could not open the widget menu:", e)); };

/**
 * The plate every widget sits in: a name strip with a "..." menu button, the body, an optional footer.
 * The plate drags the window unless the widget is locked. Buttons, links, inputs and labels inside it are
 * no-drag automatically; add the `widget-no-drag` class to any other element that must receive the pointer.
 */
export function WidgetFrame({ title, children, footer }: Props) {
  const self = useWidgetContext();
  const id = self?.id ?? window.app.widget;
  const onContextMenu = (e: MouseEvent) => { e.preventDefault(); showMenu(); };
  return (
    <section className={cx("widget-plate", self?.state.locked && "is-locked")} onContextMenu={onContextMenu}>
      <header className="widget-strip">
        <span className="widget-name label">{title ?? (id ? WIDGETS[id].name : "Widget")}</span>
        <IconButton icon="more" label="Widget menu" className="widget-more" onClick={showMenu} />
      </header>
      <div className="widget-body">{children}</div>
      {footer && <footer className="widget-footer">{footer}</footer>}
    </section>
  );
}
