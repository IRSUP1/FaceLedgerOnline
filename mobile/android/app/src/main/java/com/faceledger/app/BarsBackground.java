package com.faceledger.app;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import android.view.View;

/**
 * b109 (edge-to-edge, target 36): the window behind the page. Normally the page is drawn under the status bar
 * and the gesture bar and paints those areas itself (the navy header colour on top, the nav colour at the bottom).
 * With an old Android WebView (below 140) Capacitor keeps the page out of those areas by padding the window instead;
 * then this background shows there, so it paints the same colours: header colour in the top padding, the nav colour
 * in the bottom padding, the app background everywhere else.
 */
final class BarsBackground extends Drawable {
    private final View decor;
    private final Paint p = new Paint();
    int bg, top, bottom;

    BarsBackground(View decor, int bg, int top, int bottom) { this.decor = decor; this.bg = bg; this.top = top; this.bottom = bottom; }

    @Override
    public void draw(Canvas c) {
        Rect b = getBounds();
        p.setColor(bg); c.drawRect(b, p);
        int pt = decor != null ? decor.getPaddingTop() : 0, pb = decor != null ? decor.getPaddingBottom() : 0;
        if (pt > 0) { p.setColor(top); c.drawRect(b.left, b.top, b.right, b.top + pt, p); }
        if (pb > 0) { p.setColor(bottom); c.drawRect(b.left, b.bottom - pb, b.right, b.bottom, p); }
    }

    @Override public void setAlpha(int alpha) { /* opaque */ }
    @Override public void setColorFilter(ColorFilter cf) { /* none */ }
    @Override public int getOpacity() { return PixelFormat.OPAQUE; }
}
