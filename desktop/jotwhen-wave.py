"""Short, click-through reminder animation for GNOME/XWayland."""
import math
import os
import time

import cairo
import gi

# GNOME Wayland does not position ordinary application windows.
if os.environ.get("DISPLAY"):
    os.environ["GDK_BACKEND"] = "x11"
gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gtk, Gdk, GLib  # noqa: E402

INK = (0.10, 0.14, 0.34)
YELLOW = (1, 0.82, 0.25)
BLUE = (0.15, 0.26, 0.89)
WHITE = (1, 1, 1)
DURATION = 4.6


def render(c, t):
    c.set_operator(cairo.OPERATOR_CLEAR)
    c.paint()
    c.set_operator(cairo.OPERATOR_OVER)
    c.set_line_cap(cairo.LINE_CAP_ROUND)
    c.set_line_join(cairo.LINE_JOIN_ROUND)

    def fill(color, outline=True):
        c.set_source_rgba(*color)
        c.fill_preserve()
        if outline:
            c.set_source_rgb(*INK)
            c.set_line_width(2.7)
            c.stroke()
        else:
            c.new_path()

    def oval(x, y, rx, ry, color, outline=True):
        c.save()
        c.translate(x, y)
        c.scale(rx, ry)
        c.arc(0, 0, 1, 0, math.tau)
        c.restore()
        fill(color, outline)

    def line(x, y, u, v, width=3):
        c.set_source_rgb(*INK)
        c.set_line_width(width)
        c.move_to(x, y)
        c.line_to(u, v)
        c.stroke()

    edge = max(0, min(1, t / 1.25, (DURATION - t) / 1.25))
    x = 365 - 261 * edge * (2 - edge)
    step = math.sin(t * 19) * min(1, 5 * (1 - edge))
    wave = min(1, max(0, min(t - 1.1, 3.5 - t) * 5))
    c.save()
    c.translate(x, 91)
    oval(0, 46, 40, 5, (0.04, 0.09, 0.18, 0.19), False)
    for side in (-1, 1):
        foot = side * (14 + step * 10)
        height = 39 - max(0, side * step) * 7
        line(side * 13, 25, foot, height, 5)
        oval(foot, height, 10, 6, BLUE)

    c.translate(0, -abs(step) * 5 + 1.6 * math.sin(t * 5))
    c.rotate(0.065 * step - 0.065 * wave)
    line(-27, 5, -42, 14 + step * 8, 5)
    oval(-43, 15 + step * 8, 6, 7, WHITE)
    line(26, 6, 41, 8 - wave * 10, 5)
    c.save()
    c.translate(41, 8 - wave * 10)
    c.rotate(2.5 - wave * 2.04 + math.sin(t * 14) * wave * 0.52)
    line(0, 0, 0, -20, 5)
    c.move_to(-7, -19)
    c.curve_to(-19, -31, -13, -34, -7, -29)
    c.curve_to(-13, -44, -5, -43, -4, -34)
    c.curve_to(-4, -47, 3, -47, 2, -34)
    c.curve_to(6, -44, 12, -40, 8, -31)
    c.curve_to(15, -38, 17, -29, 9, -21)
    c.curve_to(6, -16, -3, -15, -7, -19)
    fill(WHITE)
    c.restore()

    # Folded stationery with a little blue bookmark.
    c.move_to(-22, -36)
    c.line_to(12, -36)
    c.line_to(31, -17)
    c.line_to(31, 21)
    c.curve_to(31, 32, 23, 32, 17, 32)
    c.line_to(-22, 32)
    c.curve_to(-30, 32, -32, 28, -32, 21)
    c.line_to(-32, -25)
    c.curve_to(-32, -33, -29, -36, -22, -36)
    fill(YELLOW)
    c.move_to(12, -36)
    c.line_to(12, -17)
    c.line_to(31, -17)
    fill(WHITE)
    c.rectangle(-21, -40, 9, 16)
    fill(BLUE)
    for side in (-1, 1):
        oval(side * 12, -2, 3.6, 0.8 if 2.2 < t < 2.34 else 5.7, INK, False)
        oval(side * 20, 7, 5, 2.8, (1, 0.55, 0.51), False)
    c.move_to(-6, 7)
    c.curve_to(-3, 14, 4, 14, 7, 7)
    c.set_source_rgb(*INK)
    c.set_line_width(2.6)
    c.stroke()
    c.restore()


def main():
    display = Gdk.Display.get_default()
    if not display or not Gtk.Settings.get_default().get_property("gtk-enable-animations"):
        return
    window = Gtk.Window(type=Gtk.WindowType.POPUP)
    visual = window.get_screen().get_rgba_visual()
    if not visual or not window.get_screen().is_composited():
        return
    window.set_visual(visual)
    window.set_app_paintable(True)
    window.set_accept_focus(False)
    window.set_focus_on_map(False)
    window.set_keep_above(True)
    monitor = display.get_primary_monitor() or display.get_monitor(0)
    rect = monitor.get_workarea()
    window.set_default_size(300, 150)
    window.move(rect.x + rect.width - 300, rect.y + rect.height - 164)
    window.realize()
    window.get_window().set_pass_through(True)
    start = time.monotonic()

    def draw(_window, context):
        render(context, time.monotonic() - start)
        return True

    def tick():
        if time.monotonic() - start >= DURATION:
            Gtk.main_quit()
            return False
        window.queue_draw()
        return True

    window.connect("draw", draw)
    window.show_all()
    GLib.timeout_add(20, tick)
    Gtk.main()


if __name__ == "__main__":
    main()
