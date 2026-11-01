var Game = pc.createScript("game");
(Game.prototype.postInitialize = function () {
    this.app.fire("game:initBalance"), this.app.fire("game:initBetSize");
}),
    (Game.prototype.update = function (e) {});
var FontRenderer = pc.createScript("fontRenderer");
FontRenderer.attributes.add("text", { type: "string" }),
    FontRenderer.attributes.add("maxTextLength", {
        type: "number",
        default: 256,
        description: "The maximum length of the text - used to set the initial size of the vertex buffer",
    }),
    FontRenderer.attributes.add("fontAtlas", {
        type: "asset",
        assetType: "texture",
        description: "The texture atlas that contains all the letters, this has to be a png file with an alpha channel",
    }),
    FontRenderer.attributes.add("fontJson", {
        type: "asset",
        assetType: "json",
        description: "JSON file that contains all the font metadata that was converted from an .fnt file",
    }),
    FontRenderer.attributes.add("x", { type: "number", default: 0, description: "The x coordinate in pixels" }),
    FontRenderer.attributes.add("y", { type: "number", default: 0, description: "The y coordinate in pixels" }),
    FontRenderer.attributes.add("depth", {
        type: "number",
        default: 1,
        description: "The z depth of the font compared to other fonts",
    }),
    FontRenderer.attributes.add("anchor", {
        type: "number",
        default: 0,
        description: "The anchor of the font related to the screen bounds",
        enum: [
            { topLeft: 0 },
            { top: 1 },
            { topRight: 2 },
            { left: 3 },
            { center: 4 },
            { right: 5 },
            { bottomLeft: 6 },
            { bottom: 7 },
            { bottomRight: 8 },
        ],
    }),
    FontRenderer.attributes.add("pivot", {
        type: "number",
        default: 0,
        description: "The pivot point of the font",
        enum: [
            { topLeft: 0 },
            { top: 1 },
            { topRight: 2 },
            { left: 3 },
            { center: 4 },
            { right: 5 },
            { bottomLeft: 6 },
            { bottom: 7 },
            { bottomRight: 8 },
        ],
    }),
    FontRenderer.attributes.add("tint", {
        type: "rgba",
        description: "A color that is multiplied with the current color of the font",
        default: [1, 1, 1, 1],
    }),
    FontRenderer.attributes.add("maxResHeight", {
        type: "number",
        default: 720,
        description: "The maximum resolution height of the application. Used to scale the font accordingly.",
    }),
    (FontRenderer.shader = null),
    (FontRenderer.vertexFormat = null),
    (FontRenderer.resolution = new pc.Vec2()),
    (FontRenderer.prototype.initialize = function () {
        var t = document.getElementById("application-canvas");
        (this.userOffset = new pc.Vec2()),
            (this.offset = new pc.Vec2()),
            (this.scaling = new pc.Vec2()),
            (this.anchorOffset = new pc.Vec2()),
            (this.pivotOffset = new pc.Vec2()),
            (this.width = 0),
            (this.height = 0);
        var e = this.app,
            s = e.graphicsDevice;
        if (!FontRenderer.shader) {
            var n = {
                attributes: { aPosition: pc.SEMANTIC_POSITION, aUv0: pc.SEMANTIC_TEXCOORD0 },
                vshader: [
                    "attribute vec2 aPosition;",
                    "attribute vec2 aUv0;",
                    "varying vec2 vUv0;",
                    "uniform vec2 uResolution;",
                    "uniform vec2 uOffset;",
                    "uniform vec2 uScale;",
                    "",
                    "void main(void)",
                    "{",
                    "    gl_Position = vec4(2.0 * ((uScale * aPosition.xy + uOffset) / uResolution ) - 1.0, -0.9, 1.0);",
                    "    vUv0 = aUv0;",
                    "}",
                ].join("\n"),
                fshader: [
                    "precision " + s.precision + " float;",
                    "",
                    "varying vec2 vUv0;",
                    "",
                    "uniform vec4 vTint;",
                    "",
                    "uniform sampler2D uColorMap;",
                    "",
                    "void main(void)",
                    "{",
                    "    vec4 color = texture2D(uColorMap, vUv0);",
                    "    gl_FragColor = vec4(color.rgb * vTint.rgb, color.a * vTint.a);",
                    "}",
                ].join("\n"),
            };
            FontRenderer.shader = new pc.Shader(s, n);
        }
        if (
            (FontRenderer.vertexFormat ||
                (FontRenderer.vertexFormat = new pc.VertexFormat(s, [
                    { semantic: pc.SEMANTIC_POSITION, components: 2, type: pc.ELEMENTTYPE_FLOAT32 },
                    { semantic: pc.SEMANTIC_TEXCOORD0, components: 2, type: pc.ELEMENTTYPE_FLOAT32 },
                ])),
            this.fontAtlas)
        ) {
            (this.atlas = this.fontAtlas.resource),
                (this.font = this.fontJson.resource),
                (this.vertexBuffer = new pc.VertexBuffer(
                    s,
                    FontRenderer.vertexFormat,
                    6 * this.maxTextLength,
                    pc.BUFFER_DYNAMIC
                )),
                this.updateText(this.text);
            var o = new pc.Command(
                pc.LAYER_HUD,
                pc.BLEND_NORMAL,
                function () {
                    if (this.entity.enabled) {
                        s.setShader(FontRenderer.shader);
                        var e = s.getBlending(),
                            n = s.getDepthTest(),
                            o = s.getDepthWrite();
                        s.setBlending(!0),
                            s.setDepthTest(!1),
                            s.setDepthWrite(!1),
                            s.setBlendFunction(pc.BLENDMODE_SRC_ALPHA, pc.BLENDMODE_ONE_MINUS_SRC_ALPHA),
                            FontRenderer.resolution.set(t.offsetWidth, t.offsetHeight),
                            s.scope.resolve("uResolution").setValue(FontRenderer.resolution.data),
                            s.scope.resolve("uScale").setValue(this.calculateScaling().data),
                            s.scope.resolve("uOffset").setValue(this.calculateOffset().data),
                            s.scope.resolve("uColorMap").setValue(this.atlas),
                            s.scope.resolve("vTint").setValue(this.tint.data),
                            s.setVertexBuffer(this.vertexBuffer, 0),
                            s.draw({ type: pc.PRIMITIVE_TRIANGLES, base: 0, count: 6 * this.text.length, indexed: !1 }),
                            s.setBlending(e),
                            s.setDepthTest(n),
                            s.setDepthWrite(o);
                    }
                }.bind(this)
            );
            (this.command = o),
                (o.key = this.depth),
                e.scene.drawCalls.push(o),
                this.on("attr", this.onAttributeChanged, this),
                this.on("state", this.onState),
                this.on("destroy", this.onDestroy),
                e.mouse.on("mousedown", this.onMouseDown, this),
                e.touch && e.touch.on("touchstart", this.onTouchDown, this),
                this.onState();
        }
    }),
    (FontRenderer.prototype.onMouseDown = function (t) {
        this.eventsEnabled && this.onClick(t);
    }),
    (FontRenderer.prototype.onTouchDown = function (t) {
        this.eventsEnabled && this.onClick(t.changedTouches[0]);
    }),
    (FontRenderer.prototype.onClick = function (t) {
        var e,
            s,
            n,
            o,
            i,
            r,
            a = this.app.graphicsDevice.canvas,
            h = this.scaling,
            c = this.offset,
            f = this.width,
            p = this.height;
        (e = (2 * (0 * h.x + c.x)) / FontRenderer.resolution.x - 1),
            (s = (2 * (0 * h.y + c.y)) / FontRenderer.resolution.y - 1),
            (n = (2 * (h.x * f + c.x)) / FontRenderer.resolution.x - 1),
            (o = (2 * (h.y * -p + c.y)) / FontRenderer.resolution.y - 1),
            (i = (2 * t.x) / a.offsetWidth - 1),
            (r = (2 * (a.offsetHeight - t.y)) / a.offsetHeight - 1),
            i >= e && n >= i && s >= r && r >= o && this.fire("click");
    }),
    (FontRenderer.prototype.onAttributeChanged = function (t, e, s) {
        (this.eventsEnabled = !1),
            "text" === t ? s !== e && this.updateText() : "depth" === t && (this.command.key = e);
    }),
    (FontRenderer.prototype.getTotalOffset = function (t) {
        return t.copy(this.userOffset).add(this.alignOffset);
    }),
    (FontRenderer.prototype.updateText = function () {
        this.vertexBuffer.lock();
        var t,
            e,
            s,
            n,
            o,
            i = 0,
            r = 0,
            a = i,
            h = r,
            c = this.text,
            f = c.length;
        (this.width = 0), (this.height = 0);
        var p = new pc.VertexIterator(this.vertexBuffer);
        for (o = 0; f > o; o++) {
            var d = c.charCodeAt(o),
                l = this.font.chars[d];
            if (void 0 !== l) {
                (t = l.x / this.font.common.scaleW),
                    (e = 1 - (l.y + l.height) / this.font.common.scaleH),
                    (s = (l.x + l.width) / this.font.common.scaleW),
                    (n = 1 - l.y / this.font.common.scaleH);
                var u = l.width,
                    v = l.height,
                    m = l.xoffset,
                    O = l.yoffset;
                if (
                    ((a = i + m),
                    (h = -O),
                    (this.width = Math.max(this.width, a + u)),
                    (this.height = Math.max(this.height, h + v)),
                    p.element[pc.SEMANTIC_POSITION].set(a, h - v),
                    p.element[pc.SEMANTIC_TEXCOORD0].set(t, e),
                    p.next(),
                    p.element[pc.SEMANTIC_POSITION].set(a + u, h - v),
                    p.element[pc.SEMANTIC_TEXCOORD0].set(s, e),
                    p.next(),
                    p.element[pc.SEMANTIC_POSITION].set(a, h),
                    p.element[pc.SEMANTIC_TEXCOORD0].set(t, n),
                    p.next(),
                    p.element[pc.SEMANTIC_POSITION].set(a + u, h - v),
                    p.element[pc.SEMANTIC_TEXCOORD0].set(s, e),
                    p.next(),
                    p.element[pc.SEMANTIC_POSITION].set(a + u, h),
                    p.element[pc.SEMANTIC_TEXCOORD0].set(s, n),
                    p.next(),
                    p.element[pc.SEMANTIC_POSITION].set(a, h),
                    p.element[pc.SEMANTIC_TEXCOORD0].set(t, n),
                    o == f - 1)
                )
                    p.end();
                else {
                    p.next();
                    var g = c.charCodeAt(o + 1),
                        R = 0;
                    this.font.kernings[d] && this.font.kernings[d][g] && (R = this.font.kernings[d][g]),
                        (i += l.xadvance + R);
                }
            }
        }
        this.vertexBuffer.unlock();
    }),
    (FontRenderer.prototype.calculateOffset = function () {
        var t = this.app.graphicsDevice.canvas;
        return (
            this.calculateAnchorOffset(),
            this.calculatePivotOffset(),
            this.offset
                .set(this.x * this.scaling.x, this.y * this.scaling.y)
                .add(this.userOffset)
                .add(this.anchorOffset)
                .add(this.pivotOffset),
            (this.offset.y += t.offsetHeight),
            this.offset
        );
    }),
    (FontRenderer.prototype.calculateScaling = function () {
        var t = this.app.graphicsDevice.canvas,
            e = t.offsetHeight / this.maxResHeight;
        return this.scaling.set(e, e), this.scaling;
    }),
    (FontRenderer.prototype.calculateAnchorOffset = function () {
        var t = this.app.graphicsDevice.canvas,
            e = t.offsetWidth,
            s = t.offsetHeight;
        switch (this.anchor) {
            case 0:
                this.anchorOffset.set(0, 0);
                break;
            case 1:
                this.anchorOffset.set(0.5 * e, 0);
                break;
            case 2:
                this.anchorOffset.set(e, 0);
                break;
            case 3:
                this.anchorOffset.set(0, 0.5 * -s);
                break;
            case 4:
                this.anchorOffset.set(0.5 * e, 0.5 * -s);
                break;
            case 5:
                this.anchorOffset.set(e, 0.5 * -s);
                break;
            case 6:
                this.anchorOffset.set(0, -s);
                break;
            case 7:
                this.anchorOffset.set(e / 2, -s);
                break;
            case 8:
                this.anchorOffset.set(e, -s);
                break;
            default:
                console.error("Wrong anchor: " + this.anchor);
        }
        return this.anchorOffset;
    }),
    (FontRenderer.prototype.calculatePivotOffset = function () {
        var t = this.width * this.scaling.x,
            e = this.height * this.scaling.y;
        switch (this.pivot) {
            case 0:
                this.pivotOffset.set(0, 0);
                break;
            case 1:
                this.pivotOffset.set(0.5 * -t, 0);
                break;
            case 2:
                this.pivotOffset.set(-t, 0);
                break;
            case 3:
                this.pivotOffset.set(0, 0.5 * e);
                break;
            case 4:
                this.pivotOffset.set(0.5 * -t, 0.5 * e);
                break;
            case 5:
                this.pivotOffset.set(-t, 0.5 * e);
                break;
            case 6:
                this.pivotOffset.set(0, e);
                break;
            case 7:
                this.pivotOffset.set(-t / 2, e);
                break;
            case 8:
                this.pivotOffset.set(-t, e);
                break;
            default:
                console.error("Wrong pivot: " + this.pivot);
        }
        return this.pivotOffset;
    }),
    (FontRenderer.prototype.onState = function (t) {
        this.eventsEnabled = !1;
    }),
    (FontRenderer.prototype.update = function (t) {
        this.eventsEnabled = !0;
    }),
    (FontRenderer.prototype.onDestroy = function () {
        if (this.command) {
            var t = this.app.scene.drawCalls.indexOf(this.command);
            t >= 0 && this.app.scene.drawCalls.splice(t, 1);
        }
    });
var Sprite = pc.createScript("sprite");
Sprite.attributes.add("textureAsset", { type: "asset", assetType: "texture", description: "The sprite texture" }),
    Sprite.attributes.add("pos", { type: "vec2", description: "The coordinate in pixels", placeholder: ["x", "y"] }),
    Sprite.attributes.add("size", {
        type: "vec2",
        description: "The size of sprite in pixels",
        placeholder: ["w", "h"],
        default: [128, 128],
    }),
    Sprite.attributes.add("depth", {
        type: "number",
        description: "The z depth of the sprite compared to other sprites",
        default: 1,
    }),
    Sprite.attributes.add("uPercentage", {
        type: "number",
        description: "The horizontal texture percentage that is visible (used for progress bars)",
        default: 1,
        min: 0,
        max: 1,
    }),
    Sprite.attributes.add("vPercentage", {
        type: "number",
        description: "The vertical texture percentage that is visible (used for progress bars)",
        default: 1,
        min: 0,
        max: 1,
    }),
    Sprite.attributes.add("anchor", {
        type: "number",
        default: 0,
        description: "The anchor of the sprite related to the screen bounds",
        enum: [
            { topLeft: 0 },
            { top: 1 },
            { topRight: 2 },
            { left: 3 },
            { center: 4 },
            { right: 5 },
            { bottomLeft: 6 },
            { bottom: 7 },
            { bottomRight: 8 },
        ],
    }),
    Sprite.attributes.add("pivot", {
        type: "number",
        default: 4,
        description: "The pivot point of the sprite",
        enum: [
            { topLeft: 0 },
            { top: 1 },
            { topRight: 2 },
            { left: 3 },
            { center: 4 },
            { right: 5 },
            { bottomLeft: 6 },
            { bottom: 7 },
            { bottomRight: 8 },
        ],
    }),
    Sprite.attributes.add("tint", {
        type: "rgba",
        description: "A color that is multiplied with the current color of the sprite",
        default: [1, 1, 1, 1],
    }),
    Sprite.attributes.add("maxResHeight", {
        type: "number",
        default: 720,
        description: "The maximum resolution height of the application. Used to scale the sprite accordingly.",
    }),
    (Sprite.shader = null),
    (Sprite.vertexFormat = null),
    (Sprite.resolution = new pc.Vec2()),
    (Sprite.prototype.initialize = function () {
        var e = document.getElementById("application-canvas");
        (this.userOffset = new pc.Vec2()),
            (this.offset = new pc.Vec2()),
            (this.scaling = new pc.Vec2()),
            (this.anchorOffset = new pc.Vec2()),
            (this.pivotOffset = new pc.Vec2());
        var t = this.app,
            s = t.graphicsDevice;
        if (!Sprite.shader) {
            var i = {
                attributes: { aPosition: pc.SEMANTIC_POSITION, aUv0: pc.SEMANTIC_TEXCOORD0 },
                vshader: [
                    "attribute vec2 aPosition;",
                    "attribute vec2 aUv0;",
                    "varying vec2 vUv0;",
                    "uniform vec2 uResolution;",
                    "uniform vec2 uOffset;",
                    "uniform vec2 uScale;",
                    "",
                    "void main(void)",
                    "{",
                    "    gl_Position = vec4(2.0 * ((uScale * aPosition.xy + uOffset) / uResolution ) - 1.0, -0.9, 1.0);",
                    "    vUv0 = aUv0;",
                    "}",
                ].join("\n"),
                fshader: [
                    "precision " + s.precision + " float;",
                    "",
                    "varying vec2 vUv0;",
                    "",
                    "uniform vec4 vTint;",
                    "",
                    "uniform sampler2D uColorMap;",
                    "",
                    "void main(void)",
                    "{",
                    "    vec4 color = texture2D(uColorMap, vUv0);",
                    "    gl_FragColor = vec4(color.rgb * vTint.rgb, color.a * vTint.a);",
                    "}",
                ].join("\n"),
            };
            Sprite.shader = new pc.Shader(s, i);
        }
        Sprite.vertexFormat ||
            (Sprite.vertexFormat = new pc.VertexFormat(s, [
                { semantic: pc.SEMANTIC_POSITION, components: 2, type: pc.ELEMENTTYPE_FLOAT32 },
                { semantic: pc.SEMANTIC_TEXCOORD0, components: 2, type: pc.ELEMENTTYPE_FLOAT32 },
            ])),
            (this.texture = this.textureAsset.resource),
            (this.vertexBuffer = new pc.VertexBuffer(s, Sprite.vertexFormat, 6, pc.BUFFER_DYNAMIC)),
            this.updateSprite();
        var r = new pc.Command(
            pc.LAYER_HUD,
            pc.BLEND_NORMAL,
            function () {
                this.entity.enabled &&
                    (s.setShader(Sprite.shader),
                    s.setBlending(!0),
                    s.setBlendFunction(pc.BLENDMODE_SRC_ALPHA, pc.BLENDMODE_ONE_MINUS_SRC_ALPHA),
                    s.setDepthWrite(!1),
                    s.setDepthTest(!1),
                    Sprite.resolution.set(e.offsetWidth, e.offsetHeight),
                    s.scope.resolve("uResolution").setValue(Sprite.resolution.data),
                    s.scope.resolve("uScale").setValue(this.calculateScaling().data),
                    s.scope.resolve("uOffset").setValue(this.calculateOffset().data),
                    s.scope.resolve("uColorMap").setValue(this.texture),
                    s.scope.resolve("vTint").setValue(this.tint.data),
                    s.setVertexBuffer(this.vertexBuffer, 0),
                    s.draw({ type: pc.PRIMITIVE_TRIANGLES, base: 0, count: 6, indexed: !1 }));
            }.bind(this)
        );
        (this.command = r),
            (r.key = this.depth),
            t.scene.drawCalls.push(r),
            t.mouse.on("mousedown", this.onMouseDown, this),
            t.touch && t.touch.on("touchstart", this.onTouchDown, this),
            this.on("state", this.onState),
            this.on("destroy", this.onDestroy, this),
            this.on("attr:depth", function (e) {
                (this.eventsEnabled = !1), (this.command.key = e);
            }),
            this.on("attr:size", this.updateSprite),
            this.on("attr:uPercentage", this.updateSprite),
            this.on("attr:vPercentage", this.updateSprite),
            this.onState();
    }),
    (Sprite.prototype.onMouseDown = function (e) {
        this.eventsEnabled && this.onClick(e);
    }),
    (Sprite.prototype.onTouchDown = function (e) {
        this.eventsEnabled && this.onClick(e.changedTouches[0]);
    }),
    (Sprite.prototype.onClick = function (e) {
        var t,
            s,
            i,
            r,
            o,
            a,
            n = this.app.graphicsDevice.canvas,
            c = this.scaling,
            p = this.offset;
        (t = (2 * (0 * c.x + p.x)) / Sprite.resolution.x - 1),
            (s = (2 * (0 * c.y + p.y)) / Sprite.resolution.y - 1),
            (i = (2 * (c.x * this.size.x + p.x)) / Sprite.resolution.x - 1),
            (r = (2 * (c.y * -this.size.y + p.y)) / Sprite.resolution.y - 1),
            (o = (2 * e.x) / n.offsetWidth - 1),
            (a = (2 * (n.offsetHeight - e.y)) / n.offsetHeight - 1),
            o >= t && i >= o && s >= a && a >= r && this.fire("click");
    }),
    (Sprite.prototype.updateSprite = function () {
        if (this.vertexBuffer) {
            (this.eventsEnabled = !1), this.vertexBuffer.lock();
            var e = (this.app.graphicsDevice.canvas, new pc.VertexIterator(this.vertexBuffer));
            e.element[pc.SEMANTIC_POSITION].set(0, -this.size.y),
                e.element[pc.SEMANTIC_TEXCOORD0].set(0, 0),
                e.next(),
                e.element[pc.SEMANTIC_POSITION].set(this.size.x, -this.size.y),
                e.element[pc.SEMANTIC_TEXCOORD0].set(this.uPercentage, 0),
                e.next(),
                e.element[pc.SEMANTIC_POSITION].set(0, 0),
                e.element[pc.SEMANTIC_TEXCOORD0].set(0, this.vPercentage),
                e.next(),
                e.element[pc.SEMANTIC_POSITION].set(this.size.x, -this.size.y),
                e.element[pc.SEMANTIC_TEXCOORD0].set(this.uPercentage, 0),
                e.next(),
                e.element[pc.SEMANTIC_POSITION].set(this.size.x, 0),
                e.element[pc.SEMANTIC_TEXCOORD0].set(this.uPercentage, this.vPercentage),
                e.next(),
                e.element[pc.SEMANTIC_POSITION].set(0, 0),
                e.element[pc.SEMANTIC_TEXCOORD0].set(0, this.vPercentage),
                this.vertexBuffer.unlock();
        }
    }),
    (Sprite.prototype.calculateOffset = function () {
        var e = this.app.graphicsDevice.canvas;
        return (
            this.calculateAnchorOffset(),
            this.calculatePivotOffset(),
            this.offset
                .set(this.pos.x * this.scaling.x, this.pos.y * this.scaling.y)
                .add(this.userOffset)
                .add(this.anchorOffset)
                .add(this.pivotOffset),
            (this.offset.y += e.offsetHeight),
            this.offset
        );
    }),
    (Sprite.prototype.calculateScaling = function () {
        var e = this.app.graphicsDevice.canvas,
            t = e.offsetHeight / this.maxResHeight;
        return this.scaling.set(t, t), this.scaling;
    }),
    (Sprite.prototype.calculateAnchorOffset = function () {
        var e = this.app.graphicsDevice.canvas,
            t = e.offsetWidth,
            s = e.offsetHeight;
        switch (this.anchor) {
            case 0:
                this.anchorOffset.set(0, 0);
                break;
            case 1:
                this.anchorOffset.set(0.5 * t, 0);
                break;
            case 2:
                this.anchorOffset.set(t, 0);
                break;
            case 3:
                this.anchorOffset.set(0, 0.5 * -s);
                break;
            case 4:
                this.anchorOffset.set(0.5 * t, 0.5 * -s);
                break;
            case 5:
                this.anchorOffset.set(t, 0.5 * -s);
                break;
            case 6:
                this.anchorOffset.set(0, -s);
                break;
            case 7:
                this.anchorOffset.set(t / 2, -s);
                break;
            case 8:
                this.anchorOffset.set(t, -s);
                break;
            default:
                console.error("Wrong anchor: " + this.anchor);
        }
        return this.anchorOffset;
    }),
    (Sprite.prototype.calculatePivotOffset = function () {
        var e = this.size.x * this.scaling.x,
            t = this.size.y * this.scaling.y;
        switch (this.pivot) {
            case 0:
                this.pivotOffset.set(0, 0);
                break;
            case 1:
                this.pivotOffset.set(0.5 * -e, 0);
                break;
            case 2:
                this.pivotOffset.set(-e, 0);
                break;
            case 3:
                this.pivotOffset.set(0, 0.5 * t);
                break;
            case 4:
                this.pivotOffset.set(0.5 * -e, 0.5 * t);
                break;
            case 5:
                this.pivotOffset.set(-e, 0.5 * t);
                break;
            case 6:
                this.pivotOffset.set(0, t);
                break;
            case 7:
                this.pivotOffset.set(-e / 2, t);
                break;
            case 8:
                this.pivotOffset.set(-e, t);
                break;
            default:
                console.error("Wrong pivot: " + this.pivot);
        }
        return this.pivotOffset;
    }),
    (Sprite.prototype.onState = function (e) {
        this.eventsEnabled = !1;
    }),
    (Sprite.prototype.update = function (e) {
        this.eventsEnabled = !0;
    }),
    (Sprite.prototype.onDestroy = function () {
        if (this.command) {
            var e = this.app.scene.drawCalls.indexOf(this.command);
            e >= 0 && this.app.scene.drawCalls.splice(e, 1);
        }
    });
var BalanceManager = pc.createScript("balanceManager");
(BalanceManager.prototype.initialize = function () {
    (this.balance = 1e3),
        (this.displayed_balance = 0),
        (this.increment = 10),
        this.app.on("game:initBalance", this.initBalance, this);
}),
    (BalanceManager.prototype.initBalance = function () {
        this.app.root.findByName("HUD").findByName("Balance").script.fontRenderer.text = "" + this.displayed_balance;
    }),
    (BalanceManager.prototype.getBalance = function () {
        return this.balance;
    }),
    (BalanceManager.prototype.setBalance = function (a) {
        this.balance = a;
    }),
    (BalanceManager.prototype.updateBalanceDisplay = function () {
        (this.displayed_balance = this.balance),
            (this.app.root.findByName("HUD").findByName("Balance").script.fontRenderer.text = "" + this.balance);
    }),
    (BalanceManager.prototype.update = function (a) {
        this.displayed_balance != this.balance &&
            (Math.abs(this.displayed_balance - this.balance) <= 10
                ? (this.increment = 1)
                : Math.abs(this.displayed_balance - this.balance) > 10 &&
                    Math.abs(this.displayed_balance - this.balance) <= 100
                  ? (this.increment = 5)
                  : Math.abs(this.displayed_balance - this.balance) > 100 &&
                      Math.abs(this.displayed_balance - this.balance) <= 1e3
                    ? (this.increment = 10)
                    : Math.abs(this.displayed_balance - this.balance) > 1e3 &&
                        Math.abs(this.displayed_balance - this.balance) <= 1e4
                      ? (this.increment = 100)
                      : Math.abs(this.displayed_balance - this.balance) > 1e4 && (this.increment = 1e3),
            this.displayed_balance > this.balance
                ? (this.displayed_balance -= this.increment)
                : this.displayed_balance < this.balance && (this.displayed_balance += this.increment),
            (this.app.root.findByName("HUD").findByName("Balance").script.fontRenderer.text =
                "" + this.displayed_balance));
    });
var BetManager = pc.createScript("betManager");
(BetManager.prototype.initialize = function () {
    (this.bet_size = 5),
        (this.line_size = 20),
        this.app.on("game:initBetSize", this.initBetSize, this),
        (this.increaseBetButton = this.app.root.findByName("HUD").findByName("Increase Bet Button")),
        (this.decreaseBetButton = this.app.root.findByName("HUD").findByName("Decrease Bet Button")),
        (this.maxBetButton = this.app.root.findByName("HUD").findByName("Max Bet Button")),
        this.increaseBetButton.script.sprite.on("click", this.increaseBetSize, this),
        this.decreaseBetButton.script.sprite.on("click", this.decreaseBetSize, this),
        this.maxBetButton.script.sprite.on("click", this.setMaxBet, this);
}),
    (BetManager.prototype.initBetSize = function () {
        (this.total_bet = this.bet_size * this.line_size),
            (this.app.root.findByName("HUD").findByName("Bet Size").script.fontRenderer.text = "" + this.total_bet);
    }),
    (BetManager.prototype.getTotalBet = function () {
        return this.total_bet;
    }),
    (BetManager.prototype.getLineBet = function () {
        return this.bet_size;
    }),
    (BetManager.prototype.setMaxBet = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            (spinning = this.app.root.findByName("Root").script.doSpin.spinning),
            (auto_spins_on = this.app.root.findByName("Root").script.slotMachineLogic.auto_spins_on),
            (free_spins_active = this.app.root.findByName("Root").script.slotMachineLogic.free_spins_active),
            spinning === !1 &&
                auto_spins_on === !1 &&
                free_spins_active === !1 &&
                this.maxBetButton.enabled === !0 &&
                ((this.bet_size = 100),
                (this.total_bet = this.bet_size * this.line_size),
                (this.app.root.findByName("HUD").findByName("Bet Size").script.fontRenderer.text =
                    "" + this.total_bet));
    }),
    (BetManager.prototype.increaseBetSize = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            (spinning = this.app.root.findByName("Root").script.doSpin.spinning),
            (auto_spins_on = this.app.root.findByName("Root").script.slotMachineLogic.auto_spins_on),
            (free_spins_active = this.app.root.findByName("Root").script.slotMachineLogic.free_spins_active),
            spinning === !1 &&
                auto_spins_on === !1 &&
                free_spins_active === !1 &&
                this.increaseBetButton.enabled === !0 &&
                (1 === this.bet_size
                    ? (this.bet_size = 5)
                    : 5 === this.bet_size
                      ? (this.bet_size = 10)
                      : 10 === this.bet_size
                        ? (this.bet_size = 20)
                        : 20 === this.bet_size
                          ? (this.bet_size = 50)
                          : 50 === this.bet_size && (this.bet_size = 100),
                (this.total_bet = this.bet_size * this.line_size),
                (this.app.root.findByName("HUD").findByName("Bet Size").script.fontRenderer.text =
                    "" + this.total_bet));
    }),
    (BetManager.prototype.decreaseBetSize = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            (spinning = this.app.root.findByName("Root").script.doSpin.spinning),
            (auto_spins_on = this.app.root.findByName("Root").script.slotMachineLogic.auto_spins_on),
            (free_spins_active = this.app.root.findByName("Root").script.slotMachineLogic.free_spins_active),
            spinning === !1 &&
                auto_spins_on === !1 &&
                free_spins_active === !1 &&
                this.decreaseBetButton.enabled === !0 &&
                (100 === this.bet_size
                    ? (this.bet_size = 50)
                    : 50 === this.bet_size
                      ? (this.bet_size = 20)
                      : 20 === this.bet_size
                        ? (this.bet_size = 10)
                        : 10 === this.bet_size
                          ? (this.bet_size = 5)
                          : 5 === this.bet_size && (this.bet_size = 1),
                (this.total_bet = this.bet_size * this.line_size),
                (this.app.root.findByName("HUD").findByName("Bet Size").script.fontRenderer.text =
                    "" + this.total_bet));
    }),
    (BetManager.prototype.update = function (t) {});
var DoSpin = pc.createScript("doSpin");
(DoSpin.prototype.initialize = function () {
    (this.balance = 0),
        (this.total_bet = 0),
        (this.line_bet = 0),
        (this.spinning = !1),
        (this.spinning_count = 0),
        (this.next_auto_spin_timer = -1),
        (this.result_received = !1),
        (this.spinButton = this.app.root.findByName("HUD").findByName("Spin Button Normal")),
        (this.bonus_symbols_delay = !1),
        (this.balance_manager = this.app.root.findByName("HUD").findByName("Balance").script.balanceManager),
        (this.bet_manager = this.app.root.findByName("HUD").findByName("Bet Size").script.betManager),
        (this.win_manager = this.app.root.findByName("HUD").findByName("Win Amount").script.winManager),
        this.spinButton.script.sprite.on("click", this.spinReelsClicked, this);
}),
    (DoSpin.prototype.spinReelsClicked = function () {
        console.log("Spin Reels Clicked: " + this.spinButton.enabled),
            (auto_spins_on = this.app.root.findByName("Root").script.slotMachineLogic.auto_spins_on),
            (free_spins_active = this.app.root.findByName("Root").script.slotMachineLogic.free_spins_active),
            auto_spins_on === !1 &&
                free_spins_active === !1 &&
                this.spinning === !1 &&
                this.spinButton.enabled === !0 &&
                this.spinReels();
    }),
    (DoSpin.prototype.spinReels = function () {
        console.log("Spin Reels!"),
            (this.balance_manager = this.app.root.findByName("HUD").findByName("Balance").script.balanceManager),
            (this.bet_manager = this.app.root.findByName("HUD").findByName("Bet Size").script.betManager),
            (this.balance = this.balance_manager.getBalance()),
            (this.total_bet = this.bet_manager.getTotalBet()),
            (this.line_bet = this.bet_manager.getLineBet()),
            console.log("Balance = " + this.balance),
            (this.autoSpinSelector = this.app.root.findByName("HUD").findByName("Auto Spin Selector")),
            (this.autoSpinSelector.enabled = !1),
            (auto_spins_on = this.app.root.findByName("Root").script.slotMachineLogic.auto_spins_on),
            (free_spins_active = this.app.root.findByName("Root").script.slotMachineLogic.free_spins_active),
            (this.balance >= this.total_bet || free_spins_active) && this.spinning === !1
                ? (this.hideHUD(),
                  (this.bonus_symbols_delay = !1),
                  this.balance_manager.updateBalanceDisplay(),
                  this.win_manager.hideWinDisplay(),
                  this.app.root.findByName("Root").script.slotMachineLogic.resetWinAmount(),
                  (auto_spins_on = this.app.root.findByName("Root").script.slotMachineLogic.auto_spins_on),
                  auto_spins_on && this.app.root.findByName("Root").script.slotMachineLogic.updateAutoSpins(),
                  free_spins_active && this.app.root.findByName("Root").script.slotMachineLogic.updateFreeSpins(),
                  free_spins_active === !1 &&
                      ((this.balance = this.balance - this.total_bet), this.balance_manager.setBalance(this.balance)),
                  this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Reel Start"),
                  this.app.root.findByName("Root").script.slotMachineLogic.startSpin(),
                  this.app.root.findByName("Root").script.slotMachineLogic.resetState(),
                  (this.spinning = !0))
                : this.balance < this.total_bet
                  ? console.log("Cannot afford bet!")
                  : this.spinning === !0 && console.log("Already spinning!");
    }),
    (DoSpin.prototype.showHUD = function () {
        console.log("***Show HUD"),
            (this.app.root.findByName("HUD").findByName("Spin Button Normal").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Increase Bet Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Decrease Bet Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Max Bet Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Auto Play Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Payouts Button").enabled = !0);
    }),
    (DoSpin.prototype.showFullHUD = function () {
        console.log("***Show Full HUD"),
            (this.app.root.findByName("HUD").findByName("Spin Button Normal").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Increase Bet Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Decrease Bet Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Max Bet Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Auto Play Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Payouts Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Spin Button Inactive").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Spin Button").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Win Panel").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Auto Play Panel 1").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Auto Play Inactive").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Bottom UI Panel").enabled = !0);
    }),
    (DoSpin.prototype.hideHUD = function () {
        console.log("Hide HUD"),
            (this.app.root.findByName("HUD").findByName("Spin Button Normal").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Increase Bet Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Decrease Bet Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Max Bet Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Auto Play Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Payouts Button").enabled = !1);
    }),
    (DoSpin.prototype.hideFullHUD = function () {
        console.log("Hide Full HUD"),
            (this.app.root.findByName("HUD").findByName("Spin Button Normal").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Increase Bet Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Decrease Bet Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Max Bet Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Auto Play Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Payouts Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Spin Button Inactive").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Spin Button").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Win Panel").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Auto Play Panel 1").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Auto Play Inactive").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Bottom UI Panel").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Free Spins Left").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Free Spins Counter").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Free Spins Panel").enabled = !1);
    }),
    (DoSpin.prototype.hideNumbers = function () {
        (this.app.root.findByName("HUD").findByName("Balance").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Bet Size").enabled = !1),
            (this.app.root.findByName("HUD").findByName("Win Amount").enabled = !1);
    }),
    (DoSpin.prototype.showNumbers = function () {
        (this.app.root.findByName("HUD").findByName("Balance").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Bet Size").enabled = !0),
            (this.app.root.findByName("HUD").findByName("Win Amount").enabled = !0);
    }),
    (DoSpin.prototype.setResultReceived = function () {
        console.log("Setting result received to true"), (this.result_received = !0);
    }),
    (DoSpin.prototype.queueNextAutoSpin = function () {
        this.next_auto_spin_timer = 0;
    }),
    (DoSpin.prototype.stopFifthReel = function () {
        console.log("Stop Fifth Reel"),
            this.app.root.findByName("Root").script.slotMachineLogic.removeSpinAnimSymbols(5),
            (this.result_received = !1),
            (this.spinning = !1),
            (this.spinning_count = 0),
            this.app.root.findByName("Root").script.slotMachineLogic.doneSpinning(),
            (auto_spins_on = this.app.root.findByName("Root").script.slotMachineLogic.auto_spins_on),
            (auto_spins_left = this.app.root.findByName("Root").script.slotMachineLogic.auto_spins_left),
            (free_spins_active = this.app.root.findByName("Root").script.slotMachineLogic.free_spins_active),
            (free_spins_left = this.app.root.findByName("Root").script.slotMachineLogic.free_spins_left),
            (bonus_game = this.app.root.findByName("Root").script.slotMachineLogic.bonus_game_earned),
            (stopAutoPlayButton = this.app.root.findByName("HUD").findByName("Stop Auto Play Button")),
            (autoPlayButton = this.app.root.findByName("HUD").findByName("Auto Play Button")),
            (autoPlayInactive = this.app.root.findByName("HUD").findByName("Auto Play Inactive")),
            (autoSpinsRemaining = this.app.root.findByName("HUD").findByName("Auto Spins Remaining")),
            (show_hud = !0),
            auto_spins_on === !0 && auto_spins_left > 0 && this.spinning === !1
                ? (console.log("Auto Spins Left: " + auto_spins_left), this.queueNextAutoSpin(), (show_hud = !1))
                : auto_spins_on === !1 &&
                  0 === auto_spins_left &&
                  stopAutoPlayButton.enabled === !0 &&
                  ((autoPlayButton.enabled = !0),
                  (autoPlayInactive.enabled = !0),
                  (stopAutoPlayButton.enabled = !1),
                  (autoSpinsRemaining.enabled = !1)),
            free_spins_active === !0 && free_spins_left > 0 && this.spinning === !1 && bonus_game === !1
                ? (console.log("Free Spins Left: " + free_spins_left), this.queueNextAutoSpin(), (show_hud = !1))
                : free_spins_left <= 0 && this.app.root.findByName("Root").script.slotMachineLogic.zoomedIn === !0
                  ? this.app.root.findByName("Root").script.slotMachineLogic.changeCameraAngle(2)
                  : auto_spins_on === !1 &&
                    0 === auto_spins_left &&
                    stopAutoPlayButton.enabled === !0 &&
                    ((autoPlayButton.enabled = !0),
                    (autoPlayInactive.enabled = !0),
                    (stopAutoPlayButton.enabled = !1),
                    (autoSpinsRemaining.enabled = !1)),
            show_hud && this.showHUD();
    }),
    (DoSpin.prototype.update = function (t) {
        this.spinning === !0 &&
            this.result_received === !0 &&
            (this.spinning_count++,
            this.bonus_symbols_delay === !1
                ? (1 == this.spinning_count &&
                      this.app.root.findByName("Root").script.slotMachineLogic.getResult(this.line_bet),
                  200 == this.spinning_count
                      ? (this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Reel Stop"),
                        (this.bonus_symbols_delay =
                            this.app.root.findByName("Root").script.slotMachineLogic.bonus_symbols_delay),
                        console.log("Bonus Delay: " + this.bonus_symbols_delay),
                        this.app.root.findByName("Root").script.slotMachineLogic.removeSpinAnimSymbols(1))
                      : 220 == this.spinning_count
                        ? (this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Reel Stop"),
                          this.app.root.findByName("Root").script.slotMachineLogic.removeSpinAnimSymbols(2))
                        : 240 == this.spinning_count
                          ? (this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Reel Stop"),
                            this.app.root.findByName("Root").script.slotMachineLogic.removeSpinAnimSymbols(3))
                          : 260 == this.spinning_count
                            ? (this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Reel Stop"),
                              this.app.root.findByName("Root").script.slotMachineLogic.removeSpinAnimSymbols(4))
                            : 280 == this.spinning_count &&
                              (this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Reel Stop"),
                              this.stopFifthReel()))
                : this.bonus_symbols_delay === !0 &&
                  (1 == this.spinning_count &&
                      this.app.root.findByName("Root").script.slotMachineLogic.getResult(this.line_bet),
                  200 == this.spinning_count
                      ? this.app.root.findByName("Root").script.slotMachineLogic.removeSpinAnimSymbols(1)
                      : 220 == this.spinning_count
                        ? (this.app.root.findByName("Root").script.slotMachineLogic.removeSpinAnimSymbols(2),
                          this.app.root.findByName("Sounds").findByName("Bonus Sounds").sound.play("Near Miss"))
                        : 520 == this.spinning_count
                          ? this.app.root.findByName("Root").script.slotMachineLogic.removeSpinAnimSymbols(3)
                          : 540 == this.spinning_count
                            ? this.app.root.findByName("Root").script.slotMachineLogic.removeSpinAnimSymbols(4)
                            : 560 == this.spinning_count && this.stopFifthReel())),
            (free_spins_earned = this.app.root.findByName("Root").script.slotMachineLogic.free_spins_earned),
            free_spins_earned === !1
                ? this.next_auto_spin_timer >= 0 &&
                  this.next_auto_spin_timer < 100 &&
                  (this.next_auto_spin_timer++,
                  this.next_auto_spin_timer >= 100 && ((this.next_auto_spin_timer = -1), this.spinReels()))
                : this.next_auto_spin_timer >= 0 &&
                  this.next_auto_spin_timer < 250 &&
                  (this.next_auto_spin_timer++,
                  this.next_auto_spin_timer >= 250 &&
                      (console.log("MAKE FREE SPIN PANEL VISIBLE!"),
                      (this.app.root.findByName("HUD").findByName("Free Spins Left").enabled = !0),
                      (this.app.root.findByName("HUD").findByName("Free Spins Counter").enabled = !0),
                      (this.app.root.findByName("HUD").findByName("Free Spins Panel").enabled = !0),
                      (this.next_auto_spin_timer = -1),
                      (this.app.root.findByName("Root").script.slotMachineLogic.free_spins_earned = !1),
                      (this.app.root.findByName("Root").script.slotMachineLogic.free_spins_anim_active = !1),
                      this.app.root.findByName("Root").script.slotMachineLogic.zoomedIn === !1 &&
                          this.app.root.findByName("Root").script.slotMachineLogic.changeCameraAngle(2),
                      this.spinReels()));
    });
var SlotMachineLogic = pc.createScript("slotMachineLogic");
(SlotMachineLogic.prototype.initialize = function () {
    for (
        this.anim_delay = 200,
            this.reel_velocity = 0,
            this.wind_up_speed_max = -0.5,
            this.spinning_speed_max = 0.5,
            this.velocity_increment_up = 0.005,
            this.velocity_increment_down = 0.008,
            this.spinning_animation = !1,
            this.spin_state = "WIND UP",
            this.wind_up_frames = 0,
            this.zoomedIn = !1,
            this.payouts_page = 1,
            this.winning_paylines = [],
            this.which_paylines = [],
            this.animate_paylines = !1,
            this.payline_to_animate = 0,
            this.symbols_exist = !1,
            this.auto_spins_on = !1,
            this.auto_spins_left = 0,
            this.bonus_game_earned = !1,
            this.bonus_anim_started = !1,
            this.bonus_game_payline = -1,
            this.bonus_game_symbols = [],
            this.bonus_symbols_delay = !1,
            this.bonus_game_init = !1,
            this.bonus_prize = 0,
            this.bonus_exists_reel1 = !1,
            this.bonus_exists_reel2 = !1,
            this.bonus_exists_reel3 = !1,
            this.bonus_game_amounts = [],
            this.click_boxes = [],
            this.scatter_symbols_delay = !1,
            this.free_spins_active = !1,
            this.free_spins_left = 0,
            this.free_spins_earned = !1,
            this.free_spins_anim_active = !1,
            this.reel1_array = [
                1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 8, 8, 8, 9, 10, 11, 11,
            ],
            this.reel2_array = [
                1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 8, 9, 10, 11, 11,
            ],
            this.reel3_array = [
                1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 9, 10, 11,
            ],
            this.reel4_array = [1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 7, 7, 7, 8, 8, 9, 10],
            this.reel5_array = [1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 9, 10],
            this.reel1_stops = [],
            this.reel2_stops = [],
            this.reel3_stops = [],
            this.reel4_stops = [],
            this.reel5_stops = [],
            this.row1 = [8, 8, 7, 4, 5],
            this.row2 = [2, 3, 4, 1, 1],
            this.row3 = [3, 1, 2, 5, 5],
            this.spin_anim_row0 = [1, 1, 1, 1, 1],
            this.spin_anim_row1 = [1, 1, 1, 1, 1],
            this.spin_anim_row2 = [1, 1, 1, 1, 1],
            this.spin_anim_row3 = [1, 1, 1, 1, 1],
            this.spin_anim_row4 = [1, 1, 1, 1, 1],
            this.animations1 = [null, null, null, null, null],
            this.animations2 = [null, null, null, null, null],
            this.animations3 = [null, null, null, null, null],
            this.symbols1 = [null, null, null, null, null],
            this.symbols2 = [null, null, null, null, null],
            this.symbols3 = [null, null, null, null, null],
            this.spin_anim_symbols0 = [null, null, null, null, null],
            this.spin_anim_symbols1 = [null, null, null, null, null],
            this.spin_anim_symbols2 = [null, null, null, null, null],
            this.spin_anim_symbols3 = [null, null, null, null, null],
            this.spin_anim_symbols4 = [null, null, null, null, null],
            this.payline1 = [],
            this.payline2 = [],
            this.payline3 = [],
            this.payline4 = [],
            this.payline5 = [],
            this.payline6 = [],
            this.payline7 = [],
            this.payline8 = [],
            this.payline9 = [],
            this.payline10 = [],
            this.payline11 = [],
            this.payline12 = [],
            this.payline13 = [],
            this.payline14 = [],
            this.payline15 = [],
            this.payline16 = [],
            this.payline17 = [],
            this.payline18 = [],
            this.payline19 = [],
            this.payline20 = [],
            this.payline1_rows = [],
            this.payline2_rows = [],
            this.payline3_rows = [],
            this.payline4_rows = [],
            this.payline5_rows = [],
            this.payline6_rows = [],
            this.payline7_rows = [],
            this.payline8_rows = [],
            this.payline9_rows = [],
            this.payline10_rows = [],
            this.payline11_rows = [],
            this.payline12_rows = [],
            this.payline13_rows = [],
            this.payline14_rows = [],
            this.payline15_rows = [],
            this.payline16_rows = [],
            this.payline17_rows = [],
            this.payline18_rows = [],
            this.payline19_rows = [],
            this.payline20_rows = [],
            this.symbol_graphics = [],
            this.spin_anim_symbol_graphics = [],
            this.scatter_symbol_graphics = [],
            this.bonus_symbol_graphics = [],
            this.animation_names = [],
            this.win_amount = 0,
            this.line_bet = 0,
            this.shuffleArrays(),
            this.reel1_stop_pos = Math.floor(pc.math.random(0, this.reel1_stops.length - 1)),
            this.reel2_stop_pos = Math.floor(pc.math.random(0, this.reel2_stops.length - 1)),
            this.reel4_stop_pos = Math.floor(pc.math.random(0, this.reel4_stops.length - 1)),
            this.reel3_stop_pos = Math.floor(pc.math.random(0, this.reel3_stops.length - 1)),
            this.reel5_stop_pos = Math.floor(pc.math.random(0, this.reel5_stops.length - 1)),
            this.result1 = [1, 1, 1],
            this.payout_mult1 = 10,
            this.result2 = [2, 2, 2],
            this.payout_mult2 = 15,
            this.result3 = [3, 3, 3],
            this.payout_mult3 = 15,
            this.result4 = [4, 4, 4],
            this.payout_mult4 = 20,
            this.result5 = [5, 5, 5],
            this.payout_mult5 = 20,
            this.result6 = [6, 6, 6],
            this.payout_mult6 = 25,
            this.result7 = [7, 7, 7],
            this.payout_mult7 = 30,
            this.result8 = [8, 8, 8],
            this.payout_mult8 = 40,
            this.result9 = [1, 1, 1, 1],
            this.payout_mult9 = 25,
            this.result10 = [2, 2, 2, 2],
            this.payout_mult10 = 50,
            this.result11 = [3, 3, 3, 3],
            this.payout_mult11 = 50,
            this.result12 = [4, 4, 4, 4],
            this.payout_mult12 = 75,
            this.result13 = [5, 5, 5, 5],
            this.payout_mult13 = 80,
            this.result14 = [6, 6, 6, 6],
            this.payout_mult14 = 100,
            this.result15 = [7, 7, 7, 7],
            this.payout_mult15 = 150,
            this.result16 = [8, 8, 8, 8],
            this.payout_mult16 = 225,
            this.result17 = [1, 1, 1, 1, 1],
            this.payout_mult17 = 50,
            this.result18 = [2, 2, 2, 2, 2],
            this.payout_mult18 = 100,
            this.result19 = [3, 3, 3, 3, 3],
            this.payout_mult19 = 100,
            this.result20 = [4, 4, 4, 4, 4],
            this.payout_mult20 = 200,
            this.result21 = [5, 5, 5, 5, 5],
            this.payout_mult21 = 200,
            this.result22 = [6, 6, 6, 6, 6],
            this.payout_mult22 = 300,
            this.result23 = [7, 7, 7, 7, 7],
            this.payout_mult23 = 500,
            this.result24 = [8, 8, 8, 8, 8],
            this.payout_mult24 = 1200,
            this.result25 = [6, 6],
            this.payout_mult25 = 2,
            this.result26 = [7, 7],
            this.payout_mult26 = 2,
            this.result27 = [8, 8],
            this.payout_mult27 = 3,
            this.buildSymbols(),
            this.i = 0;
        this.i < this.symbol_graphics.length;
        this.i++
    )
        this.symbol_graphics[this.i].enabled = !0;
    (this.payoutsButton = this.app.root.findByName("HUD").findByName("Payouts Button")),
        this.payoutsButton.script.sprite.on("click", this.showPayouts, this),
        this.app.root
            .findByName("Pay Table")
            .findByName("Close Button")
            .script.sprite.on("click", this.hidePayouts, this),
        this.app.root
            .findByName("Pay Table")
            .findByName("Right Button")
            .script.sprite.on("click", this.nextPayoutsScreen, this),
        this.app.root
            .findByName("Pay Table")
            .findByName("Left Button")
            .script.sprite.on("click", this.previousPayoutsScreen, this),
        console.log("OS = " + navigator.appVersion);
}),
    (SlotMachineLogic.prototype.showPayouts = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            (this.payouts_page = 1),
            this.app.root.findByName("Root").script.doSpin.hideHUD(),
            this.app.root.findByName("Root").script.doSpin.hideNumbers(),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 1").enabled = !0),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 2").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 3").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Close Button").enabled = !0),
            (this.app.root.findByName("Pay Table").findByName("Left Button").enabled = !0),
            (this.app.root.findByName("Pay Table").findByName("Right Button").enabled = !0),
            console.log("Show Payouts - Page: " + this.payouts_page);
    }),
    (SlotMachineLogic.prototype.nextPayoutsScreen = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            console.log("Previous Payouts Screen: " + this.payouts_page),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 1").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 2").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 3").enabled = !1),
            1 == this.payouts_page
                ? ((this.app.root.findByName("Pay Table").findByName("Pay Table Page 2").enabled = !0),
                  (this.payouts_page = 2))
                : 2 == this.payouts_page
                  ? ((this.app.root.findByName("Pay Table").findByName("Pay Table Page 3").enabled = !0),
                    (this.payouts_page = 3))
                  : 3 == this.payouts_page &&
                    ((this.app.root.findByName("Pay Table").findByName("Pay Table Page 1").enabled = !0),
                    (this.payouts_page = 1)),
            console.log("New Payouts Screen: " + this.payouts_page);
    }),
    (SlotMachineLogic.prototype.previousPayoutsScreen = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            console.log("Previous Payouts Screen: " + this.payouts_page),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 1").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 2").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 3").enabled = !1),
            1 == this.payouts_page
                ? ((this.app.root.findByName("Pay Table").findByName("Pay Table Page 3").enabled = !0),
                  (this.payouts_page = 3))
                : 2 == this.payouts_page
                  ? ((this.app.root.findByName("Pay Table").findByName("Pay Table Page 1").enabled = !0),
                    (this.payouts_page = 1))
                  : 3 == this.payouts_page &&
                    ((this.app.root.findByName("Pay Table").findByName("Pay Table Page 2").enabled = !0),
                    (this.payouts_page = 2)),
            console.log("New Payouts Screen: " + this.payouts_page);
    }),
    (SlotMachineLogic.prototype.hidePayouts = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            (this.payouts_page = 1),
            this.app.root.findByName("Root").script.doSpin.showHUD(),
            this.app.root.findByName("Root").script.doSpin.showNumbers(),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 1").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 2").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Pay Table Page 3").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Close Button").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Left Button").enabled = !1),
            (this.app.root.findByName("Pay Table").findByName("Right Button").enabled = !1);
    }),
    (SlotMachineLogic.prototype.setAutoSpinOn = function (i) {
        (this.auto_spins_on = !0),
            (this.auto_spins_left = i),
            (this.app.root
                .findByName("HUD")
                .findByName("Auto Spins Remaining")
                .findByName("Auto Spins Left").script.fontRenderer.text = "" + this.auto_spins_left),
            this.app.root.findByName("Root").script.doSpin.spinReels();
    }),
    (SlotMachineLogic.prototype.setAutoSpinOff = function () {
        (this.auto_spins_on = !1), (this.auto_spins_left = 0);
    }),
    (SlotMachineLogic.prototype.updateAutoSpins = function () {
        this.auto_spins_left--,
            this.auto_spins_left <= 0 && ((this.auto_spins_left = 0), (this.auto_spins_on = !1)),
            (this.app.root
                .findByName("HUD")
                .findByName("Auto Spins Remaining")
                .findByName("Auto Spins Left").script.fontRenderer.text = "" + this.auto_spins_left);
    }),
    (SlotMachineLogic.prototype.updateFreeSpins = function () {
        this.free_spins_left--,
            this.free_spins_left <= 0
                ? ((this.free_spins_left = 0),
                  (this.free_spins_active = !1),
                  (this.app.root.findByName("HUD").findByName("Free Spins Left").enabled = !1),
                  (this.app.root.findByName("HUD").findByName("Free Spins Counter").enabled = !1),
                  (this.app.root.findByName("HUD").findByName("Free Spins Panel").enabled = !1))
                : (console.log("MAKE FREE SPIN PANEL VISIBLE!"),
                  (this.app.root.findByName("HUD").findByName("Free Spins Left").enabled = !0),
                  (this.app.root.findByName("HUD").findByName("Free Spins Counter").enabled = !0),
                  (this.app.root.findByName("HUD").findByName("Free Spins Panel").enabled = !0)),
            (this.app.root.findByName("HUD").findByName("Free Spins Left").script.fontRenderer.text =
                "" + this.free_spins_left);
    }),
    (SlotMachineLogic.prototype.shuffle = function (i) {
        for (var s, t, e = i.length; 0 !== e; )
            (t = Math.floor(Math.random() * e)), (e -= 1), (s = i[e]), (i[e] = i[t]), (i[t] = s);
        return i;
    }),
    (SlotMachineLogic.prototype.shuffleArrays = function () {
        (this.reel1_stops = this.shuffle(this.reel1_array)),
            (this.reel2_stops = this.shuffle(this.reel2_array)),
            (this.reel3_stops = this.shuffle(this.reel3_array)),
            (this.reel4_stops = this.shuffle(this.reel4_array)),
            (this.reel5_stops = this.shuffle(this.reel5_array));
    }),
    (SlotMachineLogic.prototype.resetState = function () {
        (this.bonus_symbols_delay = !1),
            (this.bonus_exists_reel1 = !1),
            (this.bonus_exists_reel2 = !1),
            (this.bonus_exists_reel3 = !1),
            (this.payline_to_animate = 0),
            (this.animate_paylines = !1),
            (this.anim_delay = 290),
            (this.free_spins_anim_active = !1),
            (this.bonus_anim_started = !1),
            (this.bonus_game_init = !1),
            (this.app.root.findByName("Win States").findByName("Free Spins").enabled = !1),
            this.hideAllPaylines(),
            this.app.root.findByName("Particles").findByName("Coin Particle").script.coinParticle.stopEffect();
    }),
    (SlotMachineLogic.prototype.startSpin = function () {
        (this.reel_velocity = 0),
            this.app.root.findByName("Root").script.doSpin.setResultReceived(),
            this.startSpinAnimation();
    }),
    (SlotMachineLogic.prototype.startSpinAnimation = function () {
        (this.spin_anim_row0 = this.row1),
            (this.spin_anim_row1 = this.row1),
            (this.spin_anim_row2 = this.row2),
            (this.spin_anim_row3 = this.row3),
            (this.spin_anim_row4 = this.row1),
            this.removeSymbols(),
            this.buildSpinAnimationSymbols(),
            (this.spin_state = "WIND UP"),
            (this.spinning_animation = !0);
    }),
    (SlotMachineLogic.prototype.getResult = function (i) {
        for (
            console.log("GET RESULT!"),
                this.win_amount = 0,
                this.winning_paylines.length = 0,
                this.which_paylines.length = 0,
                this.bonus_symbols_delay = !1,
                this.line_bet = i,
                this.animations1 = [null, null, null, null, null],
                this.animations2 = [null, null, null, null, null],
                this.animations3 = [null, null, null, null, null],
                this.symbols1 = [null, null, null, null, null],
                this.symbols2 = [null, null, null, null, null],
                this.symbols3 = [null, null, null, null, null],
                this.shuffleArrays(),
                this.reel1_stop_pos = Math.floor(pc.math.random(0, this.reel1_stops.length - 1)),
                this.reel2_stop_pos = Math.floor(pc.math.random(0, this.reel2_stops.length - 1)),
                this.reel3_stop_pos = Math.floor(pc.math.random(0, this.reel3_stops.length - 1)),
                this.reel4_stop_pos = Math.floor(pc.math.random(0, this.reel4_stops.length - 1)),
                this.reel5_stop_pos = Math.floor(pc.math.random(0, this.reel5_stops.length - 1)),
                this.reel1_adjusted_pos1 = this.reel1_stop_pos,
                this.reel1_adjusted_pos2 = this.reel1_stop_pos + 1,
                this.reel1_adjusted_pos3 = this.reel1_stop_pos + 2,
                this.reel2_adjusted_pos1 = this.reel2_stop_pos,
                this.reel2_adjusted_pos2 = this.reel2_stop_pos + 1,
                this.reel2_adjusted_pos3 = this.reel2_stop_pos + 2,
                this.reel3_adjusted_pos1 = this.reel3_stop_pos,
                this.reel3_adjusted_pos2 = this.reel3_stop_pos + 1,
                this.reel3_adjusted_pos3 = this.reel3_stop_pos + 2,
                this.reel4_adjusted_pos1 = this.reel4_stop_pos,
                this.reel4_adjusted_pos2 = this.reel4_stop_pos + 1,
                this.reel4_adjusted_pos3 = this.reel4_stop_pos + 2,
                this.reel5_adjusted_pos1 = this.reel5_stop_pos,
                this.reel5_adjusted_pos2 = this.reel5_stop_pos + 1,
                this.reel5_adjusted_pos3 = this.reel5_stop_pos + 2,
                this.reel1_adjusted_pos1 >= this.reel1_stops.length &&
                    (this.reel1_adjusted_pos1 = this.reel1_adjusted_pos1 - this.reel1_stops.length),
                this.reel1_adjusted_pos1 >= this.reel1_stops.length &&
                    (this.reel1_adjusted_pos2 = this.reel1_adjusted_pos2 - this.reel1_stops.length),
                this.reel1_adjusted_pos3 >= this.reel1_stops.length &&
                    (this.reel1_adjusted_pos3 = this.reel1_adjusted_pos3 - this.reel1_stops.length),
                this.reel2_adjusted_pos1 >= this.reel2_stops.length &&
                    (this.reel2_adjusted_pos1 = this.reel2_adjusted_pos1 - this.reel2_stops.length),
                this.reel2_adjusted_pos1 >= this.reel2_stops.length &&
                    (this.reel2_adjusted_pos2 = this.reel2_adjusted_pos2 - this.reel2_stops.length),
                this.reel2_adjusted_pos3 >= this.reel2_stops.length &&
                    (this.reel2_adjusted_pos3 = this.reel2_adjusted_pos3 - this.reel2_stops.length),
                this.reel3_adjusted_pos1 >= this.reel3_stops.length &&
                    (this.reel3_adjusted_pos1 = this.reel3_adjusted_pos1 - this.reel3_stops.length),
                this.reel3_adjusted_pos1 >= this.reel3_stops.length &&
                    (this.reel3_adjusted_pos2 = this.reel3_adjusted_pos2 - this.reel3_stops.length),
                this.reel3_adjusted_pos3 >= this.reel3_stops.length &&
                    (this.reel3_adjusted_pos3 = this.reel3_adjusted_pos3 - this.reel3_stops.length),
                this.reel4_adjusted_pos1 >= this.reel4_stops.length &&
                    (this.reel4_adjusted_pos1 = this.reel4_adjusted_pos1 - this.reel4_stops.length),
                this.reel4_adjusted_pos1 >= this.reel4_stops.length &&
                    (this.reel4_adjusted_pos2 = this.reel4_adjusted_pos2 - this.reel4_stops.length),
                this.reel4_adjusted_pos3 >= this.reel4_stops.length &&
                    (this.reel4_adjusted_pos3 = this.reel4_adjusted_pos3 - this.reel4_stops.length),
                this.reel5_adjusted_pos1 >= this.reel5_stops.length &&
                    (this.reel5_adjusted_pos1 = this.reel5_adjusted_pos1 - this.reel5_stops.length),
                this.reel5_adjusted_pos1 >= this.reel5_stops.length &&
                    (this.reel5_adjusted_pos2 = this.reel5_adjusted_pos2 - this.reel5_stops.length),
                this.reel5_adjusted_pos3 >= this.reel5_stops.length &&
                    (this.reel5_adjusted_pos3 = this.reel5_adjusted_pos3 - this.reel5_stops.length),
                this.reel1_adjusted_pos1 = this.reel1_array[this.reel1_stop_pos],
                this.reel1_adjusted_pos2 = this.reel1_array[this.reel1_stop_pos] + 1,
                this.reel1_adjusted_pos3 = this.reel1_array[this.reel1_stop_pos] + 2,
                this.reel2_adjusted_pos1 = this.reel2_array[this.reel2_stop_pos],
                this.reel2_adjusted_pos2 = this.reel2_array[this.reel2_stop_pos] + 1,
                this.reel2_adjusted_pos3 = this.reel2_array[this.reel2_stop_pos] + 2,
                this.reel3_adjusted_pos1 = this.reel3_array[this.reel3_stop_pos],
                this.reel3_adjusted_pos2 = this.reel3_array[this.reel3_stop_pos] + 1,
                this.reel3_adjusted_pos3 = this.reel3_array[this.reel3_stop_pos] + 2,
                this.reel4_adjusted_pos1 = this.reel4_array[this.reel4_stop_pos],
                this.reel4_adjusted_pos2 = this.reel4_array[this.reel4_stop_pos] + 1,
                this.reel4_adjusted_pos3 = this.reel4_array[this.reel4_stop_pos] + 2,
                this.reel5_adjusted_pos1 = this.reel5_array[this.reel5_stop_pos],
                this.reel5_adjusted_pos2 = this.reel5_array[this.reel5_stop_pos] + 1,
                this.reel5_adjusted_pos3 = this.reel5_array[this.reel5_stop_pos] + 2,
                this.row1 = [
                    this.reel1_array[this.reel1_adjusted_pos1],
                    this.reel2_array[this.reel2_adjusted_pos1],
                    this.reel3_array[this.reel3_adjusted_pos1],
                    this.reel4_array[this.reel4_adjusted_pos1],
                    this.reel5_array[this.reel5_adjusted_pos1],
                ],
                this.row2 = [
                    this.reel1_array[this.reel1_adjusted_pos2],
                    this.reel2_array[this.reel2_adjusted_pos2],
                    this.reel3_array[this.reel3_adjusted_pos2],
                    this.reel4_array[this.reel4_adjusted_pos2],
                    this.reel5_array[this.reel5_adjusted_pos2],
                ],
                this.row3 = [
                    this.reel1_array[this.reel1_adjusted_pos3],
                    this.reel2_array[this.reel2_adjusted_pos3],
                    this.reel3_array[this.reel3_adjusted_pos3],
                    this.reel4_array[this.reel4_adjusted_pos3],
                    this.reel5_array[this.reel5_adjusted_pos3],
                ],
                scatter_symbols = 0,
                this.i = 0;
            this.i < this.row1.length;
            this.i++
        )
            10 == this.row1[this.i] && scatter_symbols++;
        for (this.i = 0; this.i < this.row2.length; this.i++) 10 == this.row2[this.i] && scatter_symbols++;
        for (this.i = 0; this.i < this.row3.length; this.i++) 10 == this.row3[this.i] && scatter_symbols++;
        this.createPaylines(),
            console.log("Get Result: Scatter Symbols = " + scatter_symbols),
            scatter_symbols >= 3 && console.log("Flag near miss for free spins if needed here");
    }),
    (SlotMachineLogic.prototype.doneSpinning = function () {
        this.checkForPayouts();
    }),
    (SlotMachineLogic.prototype.removeSymbols = function () {
        for (this.i = 0; this.i < this.symbol_graphics.length; this.i++) this.symbol_graphics[this.i].destroy();
        (this.symbols_exist = !1),
            (this.symbol_graphics.length = 0),
            (this.animation_names.length = 0),
            (this.scatter_symbol_graphics.length = 0),
            (this.bonus_symbol_graphics.length = 0);
    }),
    (SlotMachineLogic.prototype.removeSpinAnimSymbols = function (i) {
        if (
            ((start_val = 0),
            (end_val = 0),
            (this.spin_anim_symbol_graphics[0 + (i - 1)].enabled = !1),
            (this.spin_anim_symbol_graphics[5 + (i - 1)].enabled = !1),
            (this.spin_anim_symbol_graphics[10 + (i - 1)].enabled = !1),
            (this.spin_anim_symbol_graphics[15 + (i - 1)].enabled = !1),
            (this.spin_anim_symbol_graphics[20 + (i - 1)].enabled = !1),
            1 == i && this.buildSymbols(),
            (this.symbol_graphics[0 + (i - 1)].enabled = !0),
            (this.symbol_graphics[5 + (i - 1)].enabled = !0),
            (this.symbol_graphics[10 + (i - 1)].enabled = !0),
            5 == i)
        ) {
            for (this.i = 0; this.i < this.spin_anim_symbol_graphics.length; this.i++)
                void 0 !== this.spin_anim_symbol_graphics[this.i] &&
                    null !== this.spin_anim_symbol_graphics[this.i] &&
                    ((this.spin_anim_symbol_graphics[this.i].enabled = !0),
                    this.spin_anim_symbol_graphics[this.i].destroy());
            this.spin_anim_symbol_graphics.length = 0;
        }
    }),
    (SlotMachineLogic.prototype.addSpinAnimationGraphic = function (i, s, t) {
        var e,
            o = 6.4;
        (o = o),
            (row = i),
            (which_symbol = -1),
            (s = Math.round(10 * s) / 10),
            -3.2 === s
                ? ((reel_stop_pos = Math.round(pc.math.random(0, this.reel1_stops.length - 1))),
                  (which_symbol = this.reel1_stops[reel_stop_pos]),
                  (column = 0))
                : -1.6 === s
                  ? ((reel_stop_pos = Math.round(pc.math.random(0, this.reel2_stops.length - 1))),
                    (which_symbol = this.reel2_stops[reel_stop_pos]),
                    (column = 1))
                  : 0 === s
                    ? ((reel_stop_pos = Math.round(pc.math.random(0, this.reel3_stops.length - 1))),
                      (which_symbol = this.reel3_stops[reel_stop_pos]),
                      (column = 2))
                    : 1.6 === s
                      ? ((reel_stop_pos = Math.round(pc.math.random(0, this.reel4_stops.length - 1))),
                        (which_symbol = this.reel4_stops[reel_stop_pos]),
                        (column = 3))
                      : 3.2 === s &&
                        ((reel_stop_pos = Math.round(pc.math.random(0, this.reel5_stops.length - 1))),
                        (which_symbol = this.reel5_stops[reel_stop_pos]),
                        (column = 4)),
            1 == which_symbol
                ? ((symbols_obj = this.app.root.findByName("Symbols")),
                  (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol01-000")),
                  (e = entity.clone()),
                  e.setPosition(s, o, t),
                  symbols_obj.addChild(e))
                : 2 == which_symbol
                  ? ((symbols_obj = this.app.root.findByName("Symbols")),
                    (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol02-000")),
                    (e = entity.clone()),
                    e.setPosition(s, o, t),
                    symbols_obj.addChild(e))
                  : 3 == which_symbol
                    ? ((symbols_obj = this.app.root.findByName("Symbols")),
                      (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol03-000")),
                      (e = entity.clone()),
                      e.setPosition(s, o, t),
                      symbols_obj.addChild(e))
                    : 4 == which_symbol
                      ? ((symbols_obj = this.app.root.findByName("Symbols")),
                        (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol04-000")),
                        (e = entity.clone()),
                        e.setPosition(s, o, t),
                        symbols_obj.addChild(e))
                      : 5 == which_symbol
                        ? ((symbols_obj = this.app.root.findByName("Symbols")),
                          (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol05-000")),
                          (e = entity.clone()),
                          e.setPosition(s, o, t),
                          symbols_obj.addChild(e))
                        : 6 == which_symbol
                          ? ((symbols_obj = this.app.root.findByName("Symbols")),
                            (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol06-000")),
                            (e = entity.clone()),
                            e.setPosition(s, o, t),
                            symbols_obj.addChild(e))
                          : 7 == which_symbol
                            ? ((symbols_obj = this.app.root.findByName("Symbols")),
                              (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol07-000")),
                              (e = entity.clone()),
                              e.setPosition(s, o, t),
                              symbols_obj.addChild(e))
                            : 8 == which_symbol
                              ? ((symbols_obj = this.app.root.findByName("Symbols")),
                                (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol08-000")),
                                (e = entity.clone()),
                                e.setPosition(s, o, t),
                                symbols_obj.addChild(e))
                              : 9 == which_symbol
                                ? ((symbols_obj = this.app.root.findByName("Symbols")),
                                  (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol10-000")),
                                  (e = entity.clone()),
                                  e.setPosition(s, o, t),
                                  symbols_obj.addChild(e))
                                : 10 == which_symbol
                                  ? ((symbols_obj = this.app.root.findByName("Symbols")),
                                    (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol09-000")),
                                    (e = entity.clone()),
                                    e.setPosition(s, o, t),
                                    symbols_obj.addChild(e))
                                  : 11 == which_symbol &&
                                    ((symbols_obj = this.app.root.findByName("Symbols")),
                                    (entity = this.app.root.findByName("3d Objects").findByName("fbx_Symbol11-000")),
                                    (e = entity.clone()),
                                    e.setPosition(s, o, t),
                                    symbols_obj.addChild(e)),
            (this.spin_anim_symbol_graphics[i] = e);
    }),
    (SlotMachineLogic.prototype.buildSpinAnimationSymbols = function () {
        var i,
            s,
            t,
            e,
            o,
            a = -0.5;
        for (this.i = 0; this.i < 5; this.i++)
            for (
                0 === this.i
                    ? (o = 6.2)
                    : 1 === this.i
                      ? (o = 4.6)
                      : 2 === this.i
                        ? (o = 3)
                        : 3 === this.i
                          ? (o = 1.4)
                          : 4 === this.i && (o = -0.2),
                    this.j = 0;
                this.j < 5;
                this.j++
            )
                0 === this.j
                    ? (e = -3.2)
                    : 1 === this.j
                      ? (e = -1.6)
                      : 2 === this.j
                        ? (e = -0)
                        : 3 === this.j
                          ? (e = 1.6)
                          : 4 === this.j && (e = 3.2),
                    1 == this["spin_anim_row" + this.i][this.j]
                        ? ((i = this.app.root.findByName("Symbols")),
                          (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol01-000")),
                          (t = s.clone()),
                          t.setPosition(e, o, a),
                          i.addChild(t))
                        : 2 == this["spin_anim_row" + this.i][this.j]
                          ? ((i = this.app.root.findByName("Symbols")),
                            (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol02-000")),
                            (t = s.clone()),
                            t.setPosition(e, o, a),
                            i.addChild(t))
                          : 3 == this["spin_anim_row" + this.i][this.j]
                            ? ((i = this.app.root.findByName("Symbols")),
                              (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol03-000")),
                              (t = s.clone()),
                              t.setPosition(e, o, a),
                              i.addChild(t))
                            : 4 == this["spin_anim_row" + this.i][this.j]
                              ? ((i = this.app.root.findByName("Symbols")),
                                (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol04-000")),
                                (t = s.clone()),
                                t.setPosition(e, o, a),
                                i.addChild(t))
                              : 5 == this["spin_anim_row" + this.i][this.j]
                                ? ((i = this.app.root.findByName("Symbols")),
                                  (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol05-000")),
                                  (t = s.clone()),
                                  t.setPosition(e, o, a),
                                  i.addChild(t))
                                : 6 == this["spin_anim_row" + this.i][this.j]
                                  ? ((i = this.app.root.findByName("Symbols")),
                                    (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol06-000")),
                                    (t = s.clone()),
                                    t.setPosition(e, o, a),
                                    i.addChild(t))
                                  : 7 == this["spin_anim_row" + this.i][this.j]
                                    ? ((i = this.app.root.findByName("Symbols")),
                                      (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol07-000")),
                                      (t = s.clone()),
                                      t.setPosition(e, o, a),
                                      i.addChild(t))
                                    : 8 == this["spin_anim_row" + this.i][this.j]
                                      ? ((i = this.app.root.findByName("Symbols")),
                                        (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol08-000")),
                                        (t = s.clone()),
                                        t.setPosition(e, o, a),
                                        i.addChild(t))
                                      : 9 == this["spin_anim_row" + this.i][this.j]
                                        ? ((i = this.app.root.findByName("Symbols")),
                                          (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol10-000")),
                                          (t = s.clone()),
                                          t.setPosition(e, o, a),
                                          i.addChild(t))
                                        : 10 == this["spin_anim_row" + this.i][this.j]
                                          ? ((i = this.app.root.findByName("Symbols")),
                                            (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol09-000")),
                                            (t = s.clone()),
                                            t.setPosition(e, o, a),
                                            i.addChild(t))
                                          : 11 == this["spin_anim_row" + this.i][this.j] &&
                                            ((i = this.app.root.findByName("Symbols")),
                                            (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol11-000")),
                                            (t = s.clone()),
                                            t.setPosition(e, o, a),
                                            i.addChild(t),
                                            (flower_symbol = t.findByName("fbx_FlowerA-000")),
                                            (flower_symbol.enabled = !1)),
                    this.spin_anim_symbol_graphics.push(t);
        for (k = 0; k < this.spin_anim_symbol_graphics.length; k++)
            (currentPos = this.spin_anim_symbol_graphics[k].getPosition()),
                void 0 !== this.spin_anim_symbol_graphics[k + 5] &&
                    ((nextPos = this.spin_anim_symbol_graphics[k + 5].getPosition()),
                    console.log("Initial Distance = " + Math.abs(currentPos.y - nextPos.y)));
    }),
    (SlotMachineLogic.prototype.buildSymbols = function () {
        var i,
            s,
            t,
            e,
            o,
            a,
            n = -0.5;
        for (this.i = 1; this.i < 4; this.i++)
            for (
                1 === this.i ? (o = 4.6) : 2 === this.i ? (o = 3) : 3 === this.i && (o = 1.4), this.j = 0;
                this.j < 5;
                this.j++
            )
                0 === this.j
                    ? (e = -3.2)
                    : 1 === this.j
                      ? (e = -1.6)
                      : 2 === this.j
                        ? (e = -0)
                        : 3 === this.j
                          ? (e = 1.6)
                          : 4 === this.j && (e = 3.2),
                    1 == this["row" + this.i][this.j]
                        ? ((i = this.app.root.findByName("Symbols")),
                          (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol01-000")),
                          (t = s.clone()),
                          t.setPosition(e, o, n),
                          i.addChild(t),
                          (a = "fbx_LuckyC_Sym01_HatA-000.json"))
                        : 2 == this["row" + this.i][this.j]
                          ? ((i = this.app.root.findByName("Symbols")),
                            (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol02-000")),
                            (t = s.clone()),
                            t.setPosition(e, o, n),
                            i.addChild(t),
                            (a = "fbx_LuckyC_Sym02_KeyA-000.json"))
                          : 3 == this["row" + this.i][this.j]
                            ? ((i = this.app.root.findByName("Symbols")),
                              (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol03-000")),
                              (t = s.clone()),
                              t.setPosition(e, o, n),
                              i.addChild(t),
                              (a = "fbx_LuckyC_Sym03_StarA-000.json"))
                            : 4 == this["row" + this.i][this.j]
                              ? ((i = this.app.root.findByName("Symbols")),
                                (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol04-000")),
                                (t = s.clone()),
                                t.setPosition(e, o, n),
                                i.addChild(t),
                                (a = "fbx_LuckyC_Sym04_PennyA-000.json"))
                              : 5 == this["row" + this.i][this.j]
                                ? ((i = this.app.root.findByName("Symbols")),
                                  (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol05-000")),
                                  (t = s.clone()),
                                  t.setPosition(e, o, n),
                                  i.addChild(t),
                                  (a = "fbx_LuckyC_Sym05_HorseshoeA-000.json"))
                                : 6 == this["row" + this.i][this.j]
                                  ? ((i = this.app.root.findByName("Symbols")),
                                    (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol06-000")),
                                    (t = s.clone()),
                                    t.setPosition(e, o, n),
                                    i.addChild(t),
                                    (a = "fbx_LuckyC_Sym06_UnicornA-000.json"))
                                  : 7 == this["row" + this.i][this.j]
                                    ? ((i = this.app.root.findByName("Symbols")),
                                      (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol07-000")),
                                      (t = s.clone()),
                                      t.setPosition(e, o, n),
                                      i.addChild(t),
                                      (a = "fbx_LuckyC_Sym07_SevenA-000.json"))
                                    : 8 == this["row" + this.i][this.j]
                                      ? ((i = this.app.root.findByName("Symbols")),
                                        (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol08-000")),
                                        (t = s.clone()),
                                        t.setPosition(e, o, n),
                                        i.addChild(t),
                                        (a = "fbx_LuckyC_Sym08_PotA-000.json"))
                                      : 9 == this["row" + this.i][this.j]
                                        ? ((i = this.app.root.findByName("Symbols")),
                                          (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol10-000")),
                                          (t = s.clone()),
                                          t.setPosition(e, o, n),
                                          i.addChild(t),
                                          (a = "fbx_LuckyC_Sym10_CloverA-000.json"))
                                        : 10 == this["row" + this.i][this.j]
                                          ? ((i = this.app.root.findByName("Symbols")),
                                            (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol09-000")),
                                            (t = s.clone()),
                                            t.setPosition(e, o, n),
                                            i.addChild(t),
                                            (a = "fbx_LuckyC_Sym09_AcornA-000.json"),
                                            this.scatter_symbol_graphics.push(t))
                                          : 11 == this["row" + this.i][this.j] &&
                                            ((i = this.app.root.findByName("Symbols")),
                                            (s = this.app.root.findByName("3d Objects").findByName("fbx_Symbol11-000")),
                                            (t = s.clone()),
                                            t.setPosition(e, o, n),
                                            i.addChild(t),
                                            (a = "fbx_Symbol11-000.json"),
                                            (flower_symbol = t.findByName("fbx_FlowerA-000")),
                                            (flower_symbol.enabled = !1),
                                            this.bonus_symbol_graphics.push(t)),
                    (t.enabled = !1),
                    this.symbol_graphics.push(t),
                    this.animation_names.push(a),
                    (this["animations" + this.i][this.j] = a),
                    (this["symbols" + this.i][this.j] = t);
        this.symbols_exist = !0;
    }),
    (SlotMachineLogic.prototype.createPaylines = function () {
        for (
            this.payline1 = [this.row1[0], this.row1[1], this.row1[2], this.row1[3], this.row1[4]],
                this.payline2 = [this.row2[0], this.row2[1], this.row2[2], this.row2[3], this.row2[4]],
                this.payline3 = [this.row3[0], this.row3[1], this.row3[2], this.row3[3], this.row3[4]],
                this.payline4 = [this.row1[0], this.row2[1], this.row3[2], this.row2[3], this.row1[4]],
                this.payline5 = [this.row3[0], this.row2[1], this.row1[2], this.row2[3], this.row3[4]],
                this.payline6 = [this.row2[0], this.row1[1], this.row1[2], this.row1[3], this.row2[4]],
                this.payline7 = [this.row2[0], this.row3[1], this.row3[2], this.row3[3], this.row2[4]],
                this.payline8 = [this.row1[0], this.row1[1], this.row2[2], this.row3[3], this.row3[4]],
                this.payline9 = [this.row3[0], this.row3[1], this.row2[2], this.row1[3], this.row1[4]],
                this.payline10 = [this.row2[0], this.row3[1], this.row2[2], this.row1[3], this.row2[4]],
                this.payline11 = [this.row2[0], this.row1[1], this.row2[2], this.row3[3], this.row2[4]],
                this.payline12 = [this.row1[0], this.row2[1], this.row2[2], this.row2[3], this.row1[4]],
                this.payline13 = [this.row3[0], this.row2[1], this.row2[2], this.row2[3], this.row3[4]],
                this.payline14 = [this.row1[0], this.row2[1], this.row1[2], this.row2[3], this.row1[4]],
                this.payline15 = [this.row3[0], this.row2[1], this.row3[2], this.row2[3], this.row3[4]],
                this.payline16 = [this.row2[0], this.row2[1], this.row1[2], this.row2[3], this.row2[4]],
                this.payline17 = [this.row2[0], this.row2[1], this.row3[2], this.row2[3], this.row2[4]],
                this.payline18 = [this.row1[0], this.row1[1], this.row2[2], this.row1[3], this.row1[4]],
                this.payline19 = [this.row3[0], this.row3[1], this.row2[2], this.row3[3], this.row3[4]],
                this.payline20 = [this.row2[0], this.row3[1], this.row2[2], this.row3[3], this.row2[4]],
                this.payline1_rows = [1, 1, 1, 1, 1],
                this.payline2_rows = [2, 2, 2, 2, 2],
                this.payline3_rows = [3, 3, 3, 3, 3],
                this.payline4_rows = [1, 2, 3, 2, 1],
                this.payline5_rows = [3, 2, 1, 2, 3],
                this.payline6_rows = [2, 1, 1, 1, 2],
                this.payline7_rows = [2, 3, 3, 3, 2],
                this.payline8_rows = [1, 1, 2, 3, 3],
                this.payline9_rows = [3, 3, 2, 1, 1],
                this.payline10_rows = [2, 3, 2, 1, 2],
                this.payline11_rows = [2, 1, 2, 3, 2],
                this.payline12_rows = [1, 2, 2, 2, 1],
                this.payline13_rows = [3, 2, 2, 2, 3],
                this.payline14_rows = [1, 2, 1, 2, 1],
                this.payline15_rows = [3, 2, 3, 2, 3],
                this.payline16_rows = [2, 2, 1, 2, 2],
                this.payline17_rows = [2, 2, 3, 2, 2],
                this.payline18_rows = [1, 1, 2, 1, 1],
                this.payline19_rows = [3, 3, 2, 3, 3],
                this.payline20_rows = [2, 3, 2, 3, 2],
                this.j = 1;
            this.j < 21;
            this.j++
        )
            for (this.payline_val = this.j, this.i = 0; this.i < 9; this.i++)
                11 == this["payline" + this.payline_val][0] &&
                    11 == this["payline" + this.payline_val][1] &&
                    (console.log("Flag Near Miss for Bonus Game"), (this.bonus_symbols_delay = !0)),
                    11 == this["payline" + this.payline_val][0] &&
                        this.bonus_symbols_delay === !0 &&
                        (console.log("Bonus 1 Exists!"), (this.bonus_exists_reel1 = !0)),
                    11 == this["payline" + this.payline_val][1] &&
                        this.bonus_symbols_delay === !0 &&
                        (console.log("Bonus 2 Exists!"), (this.bonus_exists_reel2 = !0)),
                    11 == this["payline" + this.payline_val][2] &&
                        this.bonus_symbols_delay === !0 &&
                        (console.log("Bonus 3 Exists!"), (this.bonus_exists_reel3 = !0));
    }),
    (SlotMachineLogic.prototype.checkForPayouts = function () {
        for (this.payline_val = 1, scatter_symbols = 0, this.i = 0; this.i < this.row1.length; this.i++)
            10 == this.row1[this.i] && scatter_symbols++;
        for (this.i = 0; this.i < this.row2.length; this.i++) 10 == this.row2[this.i] && scatter_symbols++;
        for (this.i = 0; this.i < this.row3.length; this.i++) 10 == this.row3[this.i] && scatter_symbols++;
        for (
            console.log("Scatter Symbols = " + scatter_symbols),
                scatter_symbols >= 3 &&
                    (this.setAutoSpinOff(),
                    (this.free_spins_active = !0),
                    (this.free_spins_left += 10),
                    (this.free_spins_earned = !0)),
                console.log(
                    "Checking for bonus: " +
                        this["payline" + this.payline_val][0] +
                        ", " +
                        this["payline" + this.payline_val][1] +
                        ", " +
                        this["payline" + this.payline_val][2]
                ),
                this.j = 1;
            this.j < 21;
            this.j++
        )
            for (this.payline_val = this.j, this.i = 0; this.i < 9; this.i++)
                11 == this["payline" + this.payline_val][0] &&
                    11 == this["payline" + this.payline_val][1] &&
                    11 == this["payline" + this.payline_val][2] &&
                    (console.log("Bonus Game!"),
                    (this.bonus_game_earned = !0),
                    this.setAutoSpinOff(),
                    (this.bonus_game_payline = this.payline_val)),
                    (this["payline" + this.payline_val][0] != this.i && 9 != this["payline" + this.payline_val][0]) ||
                    (this["payline" + this.payline_val][1] != this.i && 9 != this["payline" + this.payline_val][1]) ||
                    (this["payline" + this.payline_val][2] != this.i && 9 != this["payline" + this.payline_val][2]) ||
                    (this["payline" + this.payline_val][3] != this.i && 9 != this["payline" + this.payline_val][3]) ||
                    (this["payline" + this.payline_val][4] != this.i && 9 != this["payline" + this.payline_val][4])
                        ? (this["payline" + this.payline_val][0] != this.i &&
                              9 != this["payline" + this.payline_val][0]) ||
                          (this["payline" + this.payline_val][1] != this.i &&
                              9 != this["payline" + this.payline_val][1]) ||
                          (this["payline" + this.payline_val][2] != this.i &&
                              9 != this["payline" + this.payline_val][2]) ||
                          (this["payline" + this.payline_val][3] != this.i &&
                              9 != this["payline" + this.payline_val][3]) ||
                          this["payline" + this.payline_val][4] == this.i ||
                          9 == this["payline" + this.payline_val][4]
                            ? (this["payline" + this.payline_val][0] != this.i &&
                                  9 != this["payline" + this.payline_val][0]) ||
                              (this["payline" + this.payline_val][1] != this.i &&
                                  9 != this["payline" + this.payline_val][1]) ||
                              (this["payline" + this.payline_val][2] != this.i &&
                                  9 != this["payline" + this.payline_val][2]) ||
                              this["payline" + this.payline_val][3] == this.i ||
                              9 == this["payline" + this.payline_val][3]
                                ? (6 != this.i && 7 != this.i && 8 != this.i) ||
                                  (this["payline" + this.payline_val][0] != this.i &&
                                      9 != this["payline" + this.payline_val][0]) ||
                                  9 == this["payline" + this.payline_val][1] ||
                                  (this["payline" + this.payline_val][1] != this.i &&
                                      9 != this["payline" + this.payline_val][1]) ||
                                  9 == this["payline" + this.payline_val][0] ||
                                  this["payline" + this.payline_val][2] == this.i ||
                                  9 == this["payline" + this.payline_val][2] ||
                                  (console.log("Winning payline with 2 symbols"),
                                  this.calculateWinAmount(this.payline_val, this.i, 2))
                                : this.calculateWinAmount(this.payline_val, this.i, 3)
                            : this.calculateWinAmount(this.payline_val, this.i, 4)
                        : this.calculateWinAmount(this.payline_val, this.i, 5);
        this.increasePayout(),
            this.setWinAmount(),
            this.win_amount > 0 || scatter_symbols >= 3 || this.bonus_game_earned === !0
                ? (this.animate_paylines = !0)
                : (this.animate_paylines = !1);
    }),
    (SlotMachineLogic.prototype.calculateWinAmount = function (i, s, t) {
        for (this.winning_payline = [], this.k = 0; this.k < t; this.k++) this.winning_payline.push(s);
        for (this.k = 1; this.k < 28; this.k++)
            (this.is_same = this.compareArrays(this.winning_payline, this["result" + this.k])),
                this.is_same && (this.win_amount += this["payout_mult" + this.k] * this.line_bet);
        this.winning_paylines.push(this.winning_payline), this.which_paylines.push(i);
    }),
    (SlotMachineLogic.prototype.compareArrays = function (i, s) {
        if (((this.arrays_equal = !0), i.length == s.length))
            for (this.m = 0; this.m < i.length; this.m++) i[this.m] != s[this.m] && (this.arrays_equal = !1);
        else this.arrays_equal = !1;
        return this.arrays_equal;
    }),
    (SlotMachineLogic.prototype.resetWinAmount = function () {
        (this.win_amount = 0),
            (this.balance = this.app.root
                .findByName("HUD")
                .findByName("Win Amount")
                .script.winManager.setWinAmount(this.win_amount, 20 * this.line_bet));
    }),
    (SlotMachineLogic.prototype.setWinAmount = function () {
        this.app.root
            .findByName("HUD")
            .findByName("Win Amount")
            .script.winManager.setWinAmount(this.win_amount, 20 * this.line_bet);
    }),
    (SlotMachineLogic.prototype.increasePayout = function () {
        (this.balance = this.app.root.findByName("HUD").findByName("Balance").script.balanceManager.getBalance()),
            (this.balance += this.win_amount),
            (this.balance = this.app.root
                .findByName("HUD")
                .findByName("Balance")
                .script.balanceManager.setBalance(this.balance));
    }),
    (SlotMachineLogic.prototype.playAnimation = function (i, s) {
        console.log("Play Animation for Payline " + s),
            (column_val = this["payline" + s + "_rows"][i]),
            (animation_name = this["animations" + column_val][i]),
            (symbol = this["symbols" + column_val][i]),
            "fbx_Symbol11-000.json" != animation_name &&
                ((symbol.animation.speed = 1), symbol.animation.play(animation_name));
    }),
    (SlotMachineLogic.prototype.drawPayLine = function (i) {
        console.log("Draw Payline " + i),
            (this.timer = 1.5),
            1 == i
                ? (this.app.root.findByName("Paylines").findByName("Payline 1").enabled = !0)
                : 2 == i
                  ? (this.app.root.findByName("Paylines").findByName("Payline 2").enabled = !0)
                  : 3 == i
                    ? (this.app.root.findByName("Paylines").findByName("Payline 3").enabled = !0)
                    : 4 == i
                      ? (this.app.root.findByName("Paylines").findByName("Payline 4").enabled = !0)
                      : 5 == i
                        ? (this.app.root.findByName("Paylines").findByName("Payline 5").enabled = !0)
                        : 6 == i
                          ? (this.app.root.findByName("Paylines").findByName("Payline 6").enabled = !0)
                          : 7 == i
                            ? (this.app.root.findByName("Paylines").findByName("Payline 7").enabled = !0)
                            : 8 == i
                              ? (this.app.root.findByName("Paylines").findByName("Payline 8").enabled = !0)
                              : 9 == i
                                ? (this.app.root.findByName("Paylines").findByName("Payline 9").enabled = !0)
                                : 10 == i
                                  ? (this.app.root.findByName("Paylines").findByName("Payline 10").enabled = !0)
                                  : 11 == i
                                    ? (this.app.root.findByName("Paylines").findByName("Payline 11").enabled = !0)
                                    : 12 == i
                                      ? (this.app.root.findByName("Paylines").findByName("Payline 12").enabled = !0)
                                      : 13 == i
                                        ? (this.app.root.findByName("Paylines").findByName("Payline 13").enabled = !0)
                                        : 14 == i
                                          ? (this.app.root.findByName("Paylines").findByName("Payline 14").enabled = !0)
                                          : 15 == i
                                            ? (this.app.root.findByName("Paylines").findByName("Payline 15").enabled =
                                                  !0)
                                            : 16 == i
                                              ? (this.app.root.findByName("Paylines").findByName("Payline 16").enabled =
                                                    !0)
                                              : 17 == i
                                                ? (this.app.root
                                                      .findByName("Paylines")
                                                      .findByName("Payline 17").enabled = !0)
                                                : 18 == i
                                                  ? (this.app.root
                                                        .findByName("Paylines")
                                                        .findByName("Payline 18").enabled = !0)
                                                  : 19 == i
                                                    ? (this.app.root
                                                          .findByName("Paylines")
                                                          .findByName("Payline 19").enabled = !0)
                                                    : 20 == i &&
                                                      (this.app.root
                                                          .findByName("Paylines")
                                                          .findByName("Payline 20").enabled = !0);
    }),
    (SlotMachineLogic.prototype.hideAllPaylines = function () {
        console.log("Hide All Paylines"),
            (this.app.root.findByName("Paylines").findByName("Payline 1").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 2").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 3").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 4").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 5").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 6").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 7").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 8").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 9").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 10").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 11").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 12").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 13").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 14").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 15").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 16").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 17").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 18").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 19").enabled = !1),
            (this.app.root.findByName("Paylines").findByName("Payline 20").enabled = !1);
    }),
    (SlotMachineLogic.prototype.playScatterAnimations = function () {
        for (
            console.log("Play Scatter Animations: " + this.scatter_symbol_graphics.length),
                animation_name = "fbx_LuckyC_Sym09_AcornA-000.json",
                this.i = 0;
            this.i < this.scatter_symbol_graphics.length;
            this.i++
        )
            (symbol = this.scatter_symbol_graphics[this.i]),
                (symbol.animation.speed = 1),
                symbol.animation.play(animation_name);
    }),
    (SlotMachineLogic.prototype.showClickBoxes = function () {
        for (this.click_boxes.length = 0, this.i = 0; this.i < 3; this.i++)
            (column_val = this["payline" + this.bonus_game_payline + "_rows"][this.i]),
                console.log("Payline = " + this.bonus_game_payline),
                console.log("Column Val = " + column_val),
                console.log("Row Val = " + this.i),
                1 === column_val && 0 === this.i
                    ? (this.click_boxes.push("Click Box 1"), console.log("Add Click Box 1"))
                    : 1 === column_val && 1 === this.i
                      ? (this.click_boxes.push("Click Box 2"), console.log("Add Click Box 2"))
                      : 1 === column_val && 2 === this.i
                        ? (this.click_boxes.push("Click Box 3"), console.log("Add Click Box 3"))
                        : 1 === column_val && 3 === this.i
                          ? (this.click_boxes.push("Click Box 4"), console.log("Add Click Box 4"))
                          : 1 === column_val && 4 === this.i
                            ? (this.click_boxes.push("Click Box 5"), console.log("Add Click Box 5"))
                            : 2 === column_val && 0 === this.i
                              ? (this.click_boxes.push("Click Box 6"), console.log("Add Click Box 6"))
                              : 2 === column_val && 1 === this.i
                                ? (this.click_boxes.push("Click Box 7"), console.log("Add Click Box 7"))
                                : 2 === column_val && 2 === this.i
                                  ? (this.click_boxes.push("Click Box 8"), console.log("Add Click Box 8"))
                                  : 2 === column_val && 3 === this.i
                                    ? (this.click_boxes.push("Click Box 9"), console.log("Add Click Box 9"))
                                    : 2 === column_val && 4 === this.i
                                      ? (this.click_boxes.push("Click Box 10"), console.log("Add Click Box 10"))
                                      : 3 === column_val && 0 === this.i
                                        ? (this.click_boxes.push("Click Box 11"), console.log("Add Click Box 11"))
                                        : 3 === column_val && 1 === this.i
                                          ? (this.click_boxes.push("Click Box 12"), console.log("Add Click Box 12"))
                                          : 3 === column_val && 2 === this.i
                                            ? (this.click_boxes.push("Click Box 13"), console.log("Add Click Box 13"))
                                            : 3 === column_val && 3 === this.i
                                              ? (this.click_boxes.push("Click Box 14"), console.log("Add Click Box 14"))
                                              : 3 === column_val &&
                                                4 === this.i &&
                                                (this.click_boxes.push("Click Box 15"),
                                                console.log("Add Click Box 15"));
        for (
            console.log("Click boxes: " + this.click_boxes.length), this.x = 0;
            this.x < this.click_boxes.length;
            this.x++
        )
            (click_box = this.app.root.findByName("Symbol Click Boxes").findByName(this.click_boxes[this.x])),
                (click_box.enabled = !0),
                click_box.script.sprite.on("click", this.clickBoxClicked, this);
    }),
    (SlotMachineLogic.prototype.clickBoxClicked = function (i) {
        console.log("Click box clicked"),
            this.app.root.findByName("Sounds").findByName("Bonus Sounds").sound.play("Bonus Game Over"),
            this.app.root.findByName("Root").script.doSpin.showHUD(),
            this.hideBonusFrame(),
            this.giveBonusPrize();
    }),
    (SlotMachineLogic.prototype.giveBonusPrize = function () {
        (this.win_amount += this.bonus_prize),
            this.playBonusAnimation1(),
            (this.bonus_prize_timer = 2),
            (this.bonus_game_earned = !1);
    }),
    (SlotMachineLogic.prototype.playBonusAnimation1 = function () {
        for (this.bonus_game_symbols.length = 0, this.i = 0; this.i < 3; this.i++)
            if (
                !this.bonus_anim_started &&
                ((column_val = this["payline" + this.bonus_game_payline + "_rows"][this.i]),
                (animation_name = "fbx_LadybugA-000.json"),
                (symbol = this["symbols" + column_val][this.i]),
                this.bonus_game_symbols.push(symbol),
                (anim_symbol = symbol.findByName("fbx_LadybugA-000")),
                (anim_symbol2 = symbol.findByName("fbx_FlowerA-000")),
                (do_not_animate = !1),
                null === anim_symbol &&
                    ((anim_symbol = symbol),
                    (do_not_animate = !0),
                    (animation_name = this["animations" + column_val][this.i])),
                (anim_symbol.animation.speed = 1),
                anim_symbol.animation.play(animation_name),
                !do_not_animate)
            ) {
                (anim_symbol2.enabled = !0),
                    setTimeout(this.playBonusAnimation2, 700, anim_symbol),
                    setTimeout(this.playFlowerAnimation, 200, anim_symbol2);
                var i = symbol.getLocalPosition(),
                    s = anim_symbol.getLocalRotation();
                (destX = i.x),
                    (destY = i.y),
                    (destZ = i.z + 10),
                    (rotX = s.x),
                    (rotY = s.y),
                    (rotZ = s.z),
                    (pos_speed = 2.5),
                    (rot_speed = 1.5),
                    4 === Math.floor(i.y)
                        ? -4 === Math.floor(i.x)
                            ? ((destX = -3.5),
                              (destY = -1.7),
                              (rotX = -0.5),
                              (rotY = -0.2),
                              (rotZ = 0.1),
                              (pos_speed = 2.5),
                              (rot_speed = 1.5))
                            : -2 === Math.floor(i.x)
                              ? ((destX = 3.5),
                                (destY = 1.7),
                                (destZ = i.z + 25),
                                (rotX = -0.5),
                                (rotY = 0.2),
                                (rotZ = 0.1),
                                (pos_speed = 1.5),
                                (rot_speed = 0.5))
                              : 0 === Math.floor(i.x) &&
                                ((destX = 5),
                                (destY = -3.5),
                                (rotX = -0.5),
                                (rotY = 0.2),
                                (rotZ = 0.1),
                                (pos_speed = 2.5),
                                (rot_speed = 0.5))
                        : 3 === Math.floor(i.y)
                          ? -4 === Math.floor(i.x)
                              ? ((destX = -3.5),
                                (destY = -1.7),
                                (rotX = -0.5),
                                (rotY = -0.2),
                                (rotZ = 0.1),
                                (pos_speed = 2.5),
                                (rot_speed = 1.5))
                              : -2 === Math.floor(i.x)
                                ? ((destX = 3.5),
                                  (destY = 1.7),
                                  (destZ = i.z + 25),
                                  (rotX = -0.5),
                                  (rotY = 0.2),
                                  (rotZ = 0.1),
                                  (pos_speed = 1.5),
                                  (rot_speed = 0.5))
                                : 0 === Math.floor(i.x) &&
                                  ((destX = 5),
                                  (destY = -2),
                                  (rotX = -0.5),
                                  (rotY = 0.2),
                                  (rotZ = 0.1),
                                  (pos_speed = 2.5),
                                  (rot_speed = 0.5))
                          : 1 === Math.floor(i.y) &&
                            (-4 === Math.floor(i.x)
                                ? ((destX = 8.5),
                                  (destY = 1),
                                  (rotX = -0.5),
                                  (rotY = 0.2),
                                  (rotZ = 0.1),
                                  (pos_speed = 2),
                                  (rot_speed = 1.5))
                                : -2 === Math.floor(i.x)
                                  ? ((destX = 3.5),
                                    (destY = 1.7),
                                    (destZ = i.z + 25),
                                    (rotX = -0.5),
                                    (rotY = 0.2),
                                    (rotZ = 0.1),
                                    (pos_speed = 1.5),
                                    (rot_speed = 0.5))
                                  : 0 === Math.floor(i.x) &&
                                    ((destX = 5.5),
                                    (destY = -1),
                                    (rotX = -0.5),
                                    (rotY = 0.2),
                                    (rotZ = 0.1),
                                    (pos_speed = 2.5),
                                    (rot_speed = 0.5))),
                    console.log(
                        "Rotation for " +
                            this.i +
                            ": " +
                            Math.floor(s.x) +
                            ", " +
                            Math.floor(s.y) +
                            ", " +
                            Math.floor(s.z)
                    );
                var t = anim_symbol
                        .tween(anim_symbol.getLocalPosition())
                        .to({ x: destX, y: destY, z: destZ }, pos_speed, pc.QuadraticIn),
                    e = anim_symbol
                        .tween(anim_symbol.getLocalRotation())
                        .to({ x: rotX, y: rotY, z: rotZ }, rot_speed, pc.Linear, !1);
                t.start(), e.start();
            }
        this.bonus_anim_started = !0;
    }),
    (SlotMachineLogic.prototype.playBonusAnimation2 = function (i) {
        (animation_name = "fbx_LadybugB-000.json"),
            (symbol = i.findByName("fbx_LadybugA-000")),
            (symbol.animation.speed = 5),
            symbol.animation.play(animation_name);
    }),
    (SlotMachineLogic.prototype.playFlowerAnimation = function (i) {
        (animation_name = "fbx_FlowerA-000.json"),
            (symbol = i.findByName("fbx_FlowerA-000")),
            (symbol.animation.speed = 0.5),
            symbol.animation.play(animation_name);
    }),
    (SlotMachineLogic.prototype.stopAllAnimations = function () {
        for (i = 0; i < 5; i++)
            void 0 !== this.symbols1[i].animation &&
                null !== this.symbols1[i].animation &&
                ((this.symbols1[i].animation.speed = 0), (this.symbols1[i].animation.currentTime = 0)),
                void 0 !== this.symbols2[i].animation &&
                    null !== this.symbols2[i].animation &&
                    ((this.symbols2[i].animation.speed = 0), (this.symbols2[i].animation.currentTime = 0)),
                void 0 !== this.symbols3[i].animation &&
                    null !== this.symbols3[i].animation &&
                    ((this.symbols3[i].animation.speed = 0), (this.symbols3[i].animation.currentTime = 0));
    }),
    (SlotMachineLogic.prototype.updateSymbolPositions = function () {
        for (i = 0; i < this.spin_anim_symbol_graphics.length; i++)
            if (
                void 0 !== this.spin_anim_symbol_graphics[i] &&
                null !== this.spin_anim_symbol_graphics[i] &&
                this.spin_anim_symbol_graphics[i].enabled === !0
            )
                if (((currentPosition = this.spin_anim_symbol_graphics[i].getPosition()), currentPosition.y > -1.6))
                    this.spin_anim_symbol_graphics[i].translateLocal(0, this.reel_velocity, 0);
                else if (currentPosition.y <= -1.6) {
                    var s = this.spin_anim_symbol_graphics[i];
                    void 0 !== s && null !== s && s.destroy(),
                        (this.spin_anim_symbol_graphics[i] = null),
                        this.addSpinAnimationGraphic(i, currentPosition.x, currentPosition.z);
                }
    }),
    (SlotMachineLogic.prototype.initBonusGame = function () {
        console.log("Init Bonus Game"),
            this.app.root.findByName("Sounds").findByName("Bonus Sounds").sound.play("Got Bonus"),
            (this.bonus_game_amounts.length = 0),
            (this.bonus_game_init = !0),
            this.bonus_game_amounts.push(2 * (20 * this.line_bet)),
            this.bonus_game_amounts.push(5 * (20 * this.line_bet)),
            this.bonus_game_amounts.push(10 * (20 * this.line_bet)),
            (this.bonus_game_amounts = this.shuffle(this.bonus_game_amounts)),
            console.log("Bonus Game Array = " + this.bonus_game_amounts),
            (this.bonus_prize = this.bonus_game_amounts[0]),
            this.app.root.findByName("Root").script.doSpin.hideFullHUD(),
            this.app.root.findByName("Root").script.doSpin.hideNumbers(),
            this.animateBonusFrameIn(),
            this.showClickBoxes();
    }),
    (SlotMachineLogic.prototype.changeCameraAngle = function (i) {
        this.zoomedIn === !0 ? (this.zoomedIn = !1) : (this.zoomedIn = !0),
            1 == i
                ? (this.app.root.findByName("Camera").script.lerpAndSlerpCamera.animate_camera = !0)
                : 2 == i && (this.app.root.findByName("Camera").script.lerpAndSlerpCamera2.animate_camera = !0);
    }),
    (SlotMachineLogic.prototype.animateBonusFrameIn = function () {
        console.log("Animate Bonus Frame In"),
            (top_frame = this.app.root.findByName("Bonus Frame").findByName("Bonus Frame Top")),
            (bottom_frame = this.app.root.findByName("Bonus Frame").findByName("Bonus Frame Bottom")),
            (top_frame.enabled = !0),
            (bottom_frame.enabled = !0);
        var i = top_frame.tween(top_frame.getLocalPosition()).to({ x: 0, y: 3.789, z: 2.232 }, 1, pc.QuadraticIn),
            s = bottom_frame.tween(bottom_frame.getLocalPosition()).to({ x: 0, y: 0.55, z: 3 }, 1, pc.QuadraticIn);
        i.start(), s.start(), this.changeCameraAngle(1);
    }),
    (SlotMachineLogic.prototype.hideBonusFrame = function () {
        (top_frame.enabled = !1),
            (bottom_frame.enabled = !1),
            top_frame.setLocalPosition(0, 15.713, 2.232),
            bottom_frame.setLocalPosition(22.105, 0.5, 3),
            this.app.root.findByName("Root").script.doSpin.showFullHUD(),
            this.app.root.findByName("Root").script.doSpin.showNumbers(),
            this.changeCameraAngle(1);
    }),
    (SlotMachineLogic.prototype.update = function (i) {
        if (
            (this.timer > 0 && ((this.timer -= i), this.timer <= 0 && this.hideAllPaylines()),
            this.bonus_prize_timer > 0 &&
                ((this.bonus_prize_timer -= i),
                this.bonus_prize_timer <= 0 &&
                    (this.increasePayout(),
                    this.setWinAmount(),
                    this.free_spins_left > 0 && this.setAutoSpinOn(this.free_spins_left))),
            this.animate_paylines === !0 ? this.anim_delay++ : (this.anim_delay = 190),
            (this.anim_delay > 200 &&
                this.winning_paylines.length > 0 &&
                this.symbols1.length > 0 &&
                this.symbols2.length > 0 &&
                this.symbols3.length > 0) ||
                (this.anim_delay > 200 && this.free_spins_earned === !0 && this.free_spins_anim_active === !1) ||
                (this.anim_delay > 200 && this.bonus_game_earned === !0))
        )
            if (
                (console.log("Anim Delay > 200 and winning paylines exist"),
                (this.anim_delay = 0),
                (this.free_spins_anim_active = !0),
                this.stopAllAnimations(),
                this.free_spins_earned === !0)
            )
                this.app.root.findByName("Sounds").findByName("Bonus Sounds").sound.play("Free Spins"),
                    (this.app.root.findByName("Win States").findByName("Free Spins").enabled = !0),
                    this.playScatterAnimations();
            else if (this.bonus_game_earned === !0) this.bonus_game_init === !1 && this.initBonusGame();
            else {
                for (var s = 0; s < this.winning_paylines[this.payline_to_animate].length; s++)
                    this.playAnimation(s, this.which_paylines[this.payline_to_animate]),
                        this.free_spins_left <= 0 && this.drawPayLine(this.which_paylines[this.payline_to_animate]);
                this.payline_to_animate++,
                    this.payline_to_animate >= this.winning_paylines.length && (this.payline_to_animate = 0);
            }
        this.animate_paylines === !1 &&
            this.spinning_animation === !0 &&
            ("WIND UP" == this.spin_state
                ? (this.wind_up_frames++,
                  this.reel_velocity < this.spinning_speed_max && (this.reel_velocity += this.velocity_increment_up),
                  this.updateSymbolPositions(),
                  10 == this.wind_up_frames && ((this.spin_state = "SPINNING"), (this.wind_up_frames = 0)))
                : "SPINNING" == this.spin_state &&
                  (this.reel_velocity > -1 * this.spinning_speed_max
                      ? (this.reel_velocity -= this.velocity_increment_down)
                      : (this.reel_velocity = -1 * this.spinning_speed_max),
                  this.updateSymbolPositions()));
    });
var WinManager = pc.createScript("winManager");
(WinManager.prototype.initialize = function () {
    (this.win_amount = 0),
        (this.bet_size = 0),
        (this.displayed_win = 0),
        (this.increment = 1),
        (this.hide_display_counter = -1);
}),
    (WinManager.prototype.setWinAmount = function (i, n) {
        (this.win_amount = i),
            (this.bet_size = n),
            (this.app.root.findByName("HUD").findByName("Win Amount").script.fontRenderer.text = "" + this.win_amount),
            (this.displayed_win = 0),
            (this.hide_display_counter = 0),
            i > 0 &&
                (this.showWinDisplay(),
                i >= 5 * n &&
                    this.app.root
                        .findByName("Particles")
                        .findByName("Coin Particle")
                        .script.coinParticle.startEffect());
    }),
    (WinManager.prototype.showWinDisplay = function () {
        console.log("Show Win Display"),
            (this.app.root.findByName("Win States").findByName("Win Balance").enabled = !0),
            (this.app.root.findByName("Win States").findByName("Win Balance Panel").enabled = !0),
            this.win_amount < 5 * this.bet_size
                ? ((this.app.root.findByName("Win States").findByName("Normal Win").enabled = !0),
                  this.app.root.findByName("Sounds").findByName("Win Sounds").sound.play("Win 2"))
                : this.win_amount >= 5 * this.bet_size && this.win_amount < 25 * this.bet_size
                  ? ((this.app.root.findByName("Win States").findByName("Big Win").enabled = !0),
                    this.app.root.findByName("Sounds").findByName("Win Sounds").sound.play("Win 3"))
                  : this.win_amount >= 25 * this.bet_size && this.win_amount < 50 * this.bet_size
                    ? ((this.app.root.findByName("Win States").findByName("Huge Win").enabled = !0),
                      this.app.root.findByName("Sounds").findByName("Win Sounds").sound.play("Win 4"))
                    : this.win_amount >= 50 * this.bet_size &&
                      ((this.app.root.findByName("Win States").findByName("Massive Win").enabled = !0),
                      this.app.root.findByName("Sounds").findByName("Win Sounds").sound.play("Win 5")),
            (this.app.root.findByName("Win States").findByName("Win Balance").script.fontRenderer.text =
                "" + this.displayed_win);
    }),
    (WinManager.prototype.hideWinDisplay = function () {
        (this.app.root.findByName("Win States").findByName("Win Balance").enabled = !1),
            (this.app.root.findByName("Win States").findByName("Win Balance Panel").enabled = !1),
            (this.app.root.findByName("Win States").findByName("Normal Win").enabled = !1),
            (this.app.root.findByName("Win States").findByName("Big Win").enabled = !1),
            (this.app.root.findByName("Win States").findByName("Huge Win").enabled = !1),
            (this.app.root.findByName("Win States").findByName("Massive Win").enabled = !1),
            (this.app.root.findByName("Win States").findByName("Win Balance").script.fontRenderer.text = "");
    }),
    (WinManager.prototype.update = function (i) {
        this.displayed_win != this.win_amount
            ? (Math.abs(this.displayed_win - this.win_amount) <= 10
                  ? (this.increment = 1)
                  : Math.abs(this.displayed_win - this.win_amount) > 10 &&
                      Math.abs(this.displayed_win - this.win_amount) <= 100
                    ? (this.increment = 5)
                    : Math.abs(this.displayed_win - this.win_amount) > 100 &&
                        Math.abs(this.displayed_win - this.win_amount) <= 1e3
                      ? (this.increment = 10)
                      : Math.abs(this.displayed_win - this.win_amount) > 1e3 &&
                          Math.abs(this.displayed_win - this.win_amount) <= 1e4
                        ? (this.increment = 100)
                        : Math.abs(this.displayed_win - this.win_amount) > 1e4 && (this.increment = 1e3),
              (this.displayed_win += this.increment),
              (this.app.root.findByName("Win States").findByName("Win Balance").script.fontRenderer.text =
                  "" + this.displayed_win))
            : (this.hide_display_counter >= 0 && this.hide_display_counter++,
              this.hide_display_counter >= 100 && ((this.hide_display_counter = -1), this.hideWinDisplay()));
    });
var AutoPlayManager = pc.createScript("autoPlayManager");
(AutoPlayManager.prototype.initialize = function () {
    (this.autoPlayButton = this.app.root.findByName("HUD").findByName("Auto Play Button")),
        (this.autoPlayInactive = this.app.root.findByName("HUD").findByName("Auto Play Inactive")),
        (this.closeAutoPlayButton = this.app.root.findByName("HUD").findByName("Close Auto Play Button")),
        (this.stopAutoPlayButton = this.app.root.findByName("HUD").findByName("Stop Auto Play Button")),
        (this.autoSpinsTenButton = this.app.root.findByName("HUD").findByName("Auto Spins 10")),
        (this.autoSpinsTwentyFiveButton = this.app.root.findByName("HUD").findByName("Auto Spins 25")),
        (this.autoSpinsFiftyButton = this.app.root.findByName("HUD").findByName("Auto Spins 50")),
        (this.autoSpinsOneHundredButton = this.app.root.findByName("HUD").findByName("Auto Spins 100")),
        (this.autoSpinSelector = this.app.root.findByName("HUD").findByName("Auto Spin Selector")),
        (this.autoSpinsRemaining = this.app.root.findByName("HUD").findByName("Auto Spins Remaining")),
        this.autoPlayButton.script.sprite.on("click", this.initAutoPlay, this),
        this.stopAutoPlayButton.script.sprite.on("click", this.stopAutoPlay, this),
        this.closeAutoPlayButton.script.sprite.on("click", this.closeAutoPlay, this),
        this.autoSpinsTenButton.script.sprite.on("click", this.startAutoSpinsTen, this),
        this.autoSpinsTwentyFiveButton.script.sprite.on("click", this.startAutoSpinsTwentyFive, this),
        this.autoSpinsFiftyButton.script.sprite.on("click", this.startAutoSpinsFifty, this),
        this.autoSpinsOneHundredButton.script.sprite.on("click", this.startAutoSpinsOneHundred, this),
        (this.balance_manager = this.app.root.findByName("HUD").findByName("Balance").script.balanceManager),
        (this.bet_manager = this.app.root.findByName("HUD").findByName("Bet Size").script.betManager),
        (this.balance = this.balance_manager.getBalance()),
        (this.total_bet = this.bet_manager.getTotalBet());
}),
    (AutoPlayManager.prototype.initAutoPlay = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            (this.balance = this.balance_manager.getBalance()),
            (spinning = this.app.root.findByName("Root").script.doSpin.spinning),
            (auto_spins_on = this.app.root.findByName("Root").script.slotMachineLogic.auto_spins_on),
            (free_spins_active = this.app.root.findByName("Root").script.slotMachineLogic.free_spins_active),
            spinning === !1 &&
                auto_spins_on === !1 &&
                free_spins_active === !1 &&
                ((this.autoPlayButton.enabled = !1),
                (this.autoPlayInactive.enabled = !1),
                (this.autoSpinsRemaining.enabled = !1),
                (this.autoSpinSelector.enabled = !0),
                (this.closeAutoPlayButton.enabled = !0));
    }),
    (AutoPlayManager.prototype.startAutoSpinsTen = function () {
        (this.balance = this.balance_manager.getBalance()),
            (this.total_bet = this.bet_manager.getTotalBet()),
            this.balance >= this.total_bet &&
                (this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Start Auto Spins"),
                (this.autoSpinSelector.enabled = !1),
                (this.closeAutoPlayButton.enabled = !1),
                (this.autoSpinsRemaining.enabled = !0),
                (this.autoPlayButton.enabled = !1),
                (this.autoPlayInactive.enabled = !1),
                (this.stopAutoPlayButton.enabled = !0),
                this.app.root.findByName("Root").script.slotMachineLogic.setAutoSpinOn(10));
    }),
    (AutoPlayManager.prototype.startAutoSpinsTwentyFive = function () {
        (this.balance = this.balance_manager.getBalance()),
            (this.total_bet = this.bet_manager.getTotalBet()),
            this.balance >= this.total_bet &&
                (this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Start Auto Spins"),
                (this.autoSpinSelector.enabled = !1),
                (this.closeAutoPlayButton.enabled = !1),
                (this.autoSpinsRemaining.enabled = !0),
                (this.autoPlayButton.enabled = !1),
                (this.autoPlayInactive.enabled = !1),
                (this.stopAutoPlayButton.enabled = !0),
                this.app.root.findByName("Root").script.slotMachineLogic.setAutoSpinOn(25));
    }),
    (AutoPlayManager.prototype.startAutoSpinsFifty = function () {
        (this.balance = this.balance_manager.getBalance()),
            (this.total_bet = this.bet_manager.getTotalBet()),
            this.balance >= this.total_bet &&
                (this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Start Auto Spins"),
                (this.autoSpinSelector.enabled = !1),
                (this.closeAutoPlayButton.enabled = !1),
                (this.autoSpinsRemaining.enabled = !0),
                (this.autoPlayButton.enabled = !1),
                (this.autoPlayInactive.enabled = !1),
                (this.stopAutoPlayButton.enabled = !0),
                this.app.root.findByName("Root").script.slotMachineLogic.setAutoSpinOn(50));
    }),
    (AutoPlayManager.prototype.startAutoSpinsOneHundred = function () {
        (this.balance = this.balance_manager.getBalance()),
            (this.total_bet = this.bet_manager.getTotalBet()),
            this.balance >= this.total_bet &&
                (this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Start Auto Spins"),
                (this.autoSpinSelector.enabled = !1),
                (this.closeAutoPlayButton.enabled = !1),
                (this.autoSpinsRemaining.enabled = !0),
                (this.autoPlayButton.enabled = !1),
                (this.autoPlayInactive.enabled = !1),
                (this.stopAutoPlayButton.enabled = !0),
                this.app.root.findByName("Root").script.slotMachineLogic.setAutoSpinOn(100));
    }),
    (AutoPlayManager.prototype.stopAutoPlay = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            (this.autoSpinsRemaining.enabled = !1),
            (this.autoSpinSelector.enabled = !1),
            (this.closeAutoPlayButton.enabled = !1),
            (this.autoPlayButton.enabled = !0),
            (this.autoPlayInactive.enabled = !0),
            (this.stopAutoPlayButton.enabled = !1),
            this.app.root.findByName("Root").script.slotMachineLogic.setAutoSpinOff();
    }),
    (AutoPlayManager.prototype.closeAutoPlay = function () {
        this.app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click"),
            (this.autoSpinsRemaining.enabled = !1),
            (this.autoSpinSelector.enabled = !1),
            (this.closeAutoPlayButton.enabled = !1),
            (this.autoPlayButton.enabled = !0),
            (this.autoPlayInactive.enabled = !0),
            (this.stopAutoPlayButton.enabled = !1);
    }),
    (AutoPlayManager.prototype.update = function (t) {});
pc.extend(
    pc,
    (function () {
        var t = function (t) {
            (this._app = t), (this._tweens = []), (this._add = []);
        };
        t.prototype = {
            add: function (t) {
                return this._add.push(t), t;
            },
            update: function (t) {
                for (var i = 0, e = this._tweens.length; e > i; )
                    this._tweens[i].update(t) ? i++ : (this._tweens.splice(i, 1), e--);
                this._add.length && ((this._tweens = this._tweens.concat(this._add)), (this._add.length = 0));
            },
        };
        var i = function (t, i, e) {
            pc.events.attach(this),
                (this.manager = i),
                e && (this.entity = null),
                (this.time = 0),
                (this.complete = !1),
                (this.playing = !1),
                (this.stopped = !0),
                (this.pending = !1),
                (this.target = t),
                (this.duration = 0),
                (this._currentDelay = 0),
                (this.timeScale = 1),
                (this._reverse = !1),
                (this._delay = 0),
                (this._yoyo = !1),
                (this._count = 0),
                (this._numRepeats = 0),
                (this._repeatDelay = 0),
                (this._from = !1),
                (this._slerp = !1),
                (this._fromQuat = new pc.Quat()),
                (this._toQuat = new pc.Quat()),
                (this._quat = new pc.Quat()),
                (this.easing = pc.EASE_LINEAR),
                (this._sv = {}),
                (this._ev = {});
        };
        i.prototype = {
            to: function (t, i, e, s, n, r) {
                return (
                    t instanceof pc.Vec3
                        ? (this._properties = { x: t.x, y: t.y, z: t.z })
                        : t instanceof pc.Color
                          ? ((this._properties = { r: t.r, g: t.g, b: t.b }),
                            void 0 !== t.a && (this._properties.a = t.a))
                          : (this._properties = t),
                    (this.duration = i),
                    e && (this.easing = e),
                    s && this.delay(s),
                    n && this.repeat(n),
                    r && this.yoyo(r),
                    this
                );
            },
            from: function (t, i, e, s, n, r) {
                return (
                    t instanceof pc.Vec3
                        ? (this._properties = { x: t.x, y: t.y, z: t.z })
                        : t instanceof pc.Color
                          ? ((this._properties = { r: t.r, g: t.g, b: t.b }),
                            void 0 !== t.a && (this._properties.a = t.a))
                          : (this._properties = t),
                    (this.duration = i),
                    e && (this.easing = e),
                    s && this.delay(s),
                    n && this.repeat(n),
                    r && this.yoyo(r),
                    (this._from = !0),
                    this
                );
            },
            rotate: function (t, i, e, s, n, r) {
                return (
                    t instanceof pc.Quat
                        ? (this._properties = { x: t.x, y: t.y, z: t.z, w: t.w })
                        : t instanceof pc.Vec3
                          ? (this._properties = { x: t.x, y: t.y, z: t.z })
                          : t instanceof pc.Color
                            ? ((this._properties = { r: t.r, g: t.g, b: t.b }),
                              void 0 !== t.a && (this._properties.a = t.a))
                            : (this._properties = t),
                    (this.duration = i),
                    e && (this.easing = e),
                    s && this.delay(s),
                    n && this.repeat(n),
                    r && this.yoyo(r),
                    (this._slerp = !0),
                    this
                );
            },
            start: function () {
                if (
                    ((this.playing = !0),
                    (this.complete = !1),
                    (this.stopped = !1),
                    (this._count = 0),
                    (this.pending = this._delay > 0),
                    this._reverse && !this.pending ? (this.time = this.duration) : (this.time = 0),
                    this._from)
                ) {
                    for (var t in this._properties) (this._sv[t] = this._properties[t]), (this._ev[t] = this.target[t]);
                    if (this._slerp) {
                        this._toQuat.setFromEulerAngles(this.target.x, this.target.y, this.target.z);
                        var i = void 0 !== this._properties.x ? this._properties.x : this.target.x,
                            e = void 0 !== this._properties.y ? this._properties.y : this.target.y,
                            s = void 0 !== this._properties.z ? this._properties.z : this.target.z;
                        this._fromQuat.setFromEulerAngles(i, e, s);
                    }
                } else {
                    for (var t in this._properties) (this._sv[t] = this.target[t]), (this._ev[t] = this._properties[t]);
                    if (this._slerp) {
                        this._fromQuat.setFromEulerAngles(this.target.x, this.target.y, this.target.z);
                        var i = void 0 !== this._properties.x ? this._properties.x : this.target.x,
                            e = void 0 !== this._properties.y ? this._properties.y : this.target.y,
                            s = void 0 !== this._properties.z ? this._properties.z : this.target.z;
                        this._toQuat.setFromEulerAngles(i, e, s);
                    }
                }
                return (this._currentDelay = this._delay), this.manager.add(this), this;
            },
            pause: function () {
                this.playing = !1;
            },
            resume: function () {
                this.playing = !0;
            },
            stop: function () {
                (this.playing = !1), (this.stopped = !0);
            },
            delay: function (t) {
                return (this._delay = t), (this.pending = !0), this;
            },
            repeat: function (t, i) {
                return (
                    (this._count = 0),
                    (this._numRepeats = t),
                    i ? (this._repeatDelay = i) : (this._repeatDelay = 0),
                    this
                );
            },
            loop: function (t) {
                return t ? ((this._count = 0), (this._numRepeats = 1 / 0)) : (this._numRepeats = 0), this;
            },
            yoyo: function (t) {
                return (this._yoyo = t), this;
            },
            reverse: function () {
                return (this._reverse = !this._reverse), this;
            },
            chain: function () {
                for (var t = arguments.length; t--; )
                    t > 0 ? (arguments[t - 1]._chained = arguments[t]) : (this._chained = arguments[t]);
                return this;
            },
            update: function (t) {
                if (this.stopped) return !1;
                if (!this.playing) return !0;
                if (
                    (!this._reverse || this.pending
                        ? (this.time += t * this.timeScale)
                        : (this.time -= t * this.timeScale),
                    this.pending)
                ) {
                    if (!(this.time > this._currentDelay)) return !0;
                    this._reverse
                        ? (this.time = this.duration - (this.time - this._currentDelay))
                        : (this.time = this.time - this._currentDelay),
                        (this.pending = !1);
                }
                var i = 0;
                ((!this._reverse && this.time > this.duration) || (this._reverse && this.time < 0)) &&
                    (this._count++,
                    (this.complete = !0),
                    (this.playing = !1),
                    this._reverse
                        ? ((i = this.duration - this.time), (this.time = 0))
                        : ((i = this.time - this.duration), (this.time = this.duration)));
                var e,
                    s,
                    n = this.time / this.duration,
                    r = this.easing(n);
                for (var h in this._properties)
                    (e = this._sv[h]), (s = this._ev[h]), (this.target[h] = e + (s - e) * r);
                if (
                    (this._slerp && this._quat.slerp(this._fromQuat, this._toQuat, r),
                    this.entity &&
                        ((this.entity.dirtyLocal = !0),
                        (this.entity.dirtyWorld = !0),
                        this._slerp && this.entity.setLocalRotation(this._quat)),
                    this.fire("update", t),
                    this.complete)
                ) {
                    var a = this._repeat(i);
                    return (
                        a ? this.fire("loop") : (this.fire("complete", i), this._chained && this._chained.start()), a
                    );
                }
                return !0;
            },
            _repeat: function (t) {
                if (this._count < this._numRepeats) {
                    if (
                        (this._reverse ? (this.time = this.duration - t) : (this.time = t),
                        (this.complete = !1),
                        (this.playing = !0),
                        (this._currentDelay = this._repeatDelay),
                        (this.pending = !0),
                        this._yoyo)
                    ) {
                        for (var i in this._properties)
                            (tmp = this._sv[i]), (this._sv[i] = this._ev[i]), (this._ev[i] = tmp);
                        this._slerp &&
                            (this._quat.copy(this._fromQuat),
                            this._fromQuat.copy(this._toQuat),
                            this._toQuat.copy(this._quat));
                    }
                    return !0;
                }
                return !1;
            },
        };
        var e = function (t) {
                return t;
            },
            s = function (t) {
                return t * t;
            },
            n = function (t) {
                return t * (2 - t);
            },
            r = function (t) {
                return (t *= 2) < 1 ? 0.5 * t * t : -0.5 * (--t * (t - 2) - 1);
            },
            h = function (t) {
                return t * t * t;
            },
            a = function (t) {
                return --t * t * t + 1;
            },
            o = function (t) {
                return (t *= 2) < 1 ? 0.5 * t * t * t : 0.5 * ((t -= 2) * t * t + 2);
            },
            u = function (t) {
                return t * t * t * t;
            },
            p = function (t) {
                return 1 - --t * t * t * t;
            },
            c = function (t) {
                return (t *= 2) < 1 ? 0.5 * t * t * t * t : -0.5 * ((t -= 2) * t * t * t - 2);
            },
            _ = function (t) {
                return t * t * t * t * t;
            },
            f = function (t) {
                return --t * t * t * t * t + 1;
            },
            l = function (t) {
                return (t *= 2) < 1 ? 0.5 * t * t * t * t * t : 0.5 * ((t -= 2) * t * t * t * t + 2);
            },
            d = function (t) {
                return 0 === t ? 0 : 1 === t ? 1 : 1 - Math.cos((t * Math.PI) / 2);
            },
            y = function (t) {
                return 0 === t ? 0 : 1 === t ? 1 : Math.sin((t * Math.PI) / 2);
            },
            g = function (t) {
                return 0 === t ? 0 : 1 === t ? 1 : 0.5 * (1 - Math.cos(Math.PI * t));
            },
            v = function (t) {
                return 0 === t ? 0 : Math.pow(1024, t - 1);
            },
            m = function (t) {
                return 1 === t ? 1 : 1 - Math.pow(2, -10 * t);
            },
            M = function (t) {
                return 0 === t
                    ? 0
                    : 1 === t
                      ? 1
                      : (t *= 2) < 1
                        ? 0.5 * Math.pow(1024, t - 1)
                        : 0.5 * (-Math.pow(2, -10 * (t - 1)) + 2);
            },
            w = function (t) {
                return 1 - Math.sqrt(1 - t * t);
            },
            I = function (t) {
                return Math.sqrt(1 - --t * t);
            },
            Q = function (t) {
                return (t *= 2) < 1 ? -0.5 * (Math.sqrt(1 - t * t) - 1) : 0.5 * (Math.sqrt(1 - (t -= 2) * t) + 1);
            },
            x = function (t) {
                var i,
                    e = 0.1,
                    s = 0.4;
                return 0 === t
                    ? 0
                    : 1 === t
                      ? 1
                      : (!e || 1 > e ? ((e = 1), (i = s / 4)) : (i = (s * Math.asin(1 / e)) / (2 * Math.PI)),
                        -(e * Math.pow(2, 10 * (t -= 1)) * Math.sin(((t - i) * (2 * Math.PI)) / s)));
            },
            O = function (t) {
                var i,
                    e = 0.1,
                    s = 0.4;
                return 0 === t
                    ? 0
                    : 1 === t
                      ? 1
                      : (!e || 1 > e ? ((e = 1), (i = s / 4)) : (i = (s * Math.asin(1 / e)) / (2 * Math.PI)),
                        e * Math.pow(2, -10 * t) * Math.sin(((t - i) * (2 * Math.PI)) / s) + 1);
            },
            z = function (t) {
                var i,
                    e = 0.1,
                    s = 0.4;
                return 0 === t
                    ? 0
                    : 1 === t
                      ? 1
                      : (!e || 1 > e ? ((e = 1), (i = s / 4)) : (i = (s * Math.asin(1 / e)) / (2 * Math.PI)),
                        (t *= 2) < 1
                            ? -0.5 * (e * Math.pow(2, 10 * (t -= 1)) * Math.sin(((t - i) * (2 * Math.PI)) / s))
                            : e * Math.pow(2, -10 * (t -= 1)) * Math.sin(((t - i) * (2 * Math.PI)) / s) * 0.5 + 1);
            },
            E = function (t) {
                var i = 1.70158;
                return t * t * ((i + 1) * t - i);
            },
            D = function (t) {
                var i = 1.70158;
                return --t * t * ((i + 1) * t + i) + 1;
            },
            P = function (t) {
                var i = 2.5949095;
                return (t *= 2) < 1 ? 0.5 * (t * t * ((i + 1) * t - i)) : 0.5 * ((t -= 2) * t * ((i + 1) * t + i) + 2);
            },
            b = function (t) {
                return 1 - q(1 - t);
            },
            q = function (t) {
                return 1 / 2.75 > t
                    ? 7.5625 * t * t
                    : 2 / 2.75 > t
                      ? 7.5625 * (t -= 1.5 / 2.75) * t + 0.75
                      : 2.5 / 2.75 > t
                        ? 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375
                        : 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
            },
            A = function (t) {
                return 0.5 > t ? 0.5 * b(2 * t) : 0.5 * q(2 * t - 1) + 0.5;
            };
        return {
            TweenManager: t,
            Tween: i,
            Linear: e,
            QuadraticIn: s,
            QuadraticOut: n,
            QuadraticInOut: r,
            CubicIn: h,
            CubicOut: a,
            CubicInOut: o,
            QuarticIn: u,
            QuarticOut: p,
            QuarticInOut: c,
            QuinticIn: _,
            QuinticOut: f,
            QuinticInOut: l,
            SineIn: d,
            SineOut: y,
            SineInOut: g,
            ExponentialIn: v,
            ExponentialOut: m,
            ExponentialInOut: M,
            CircularIn: w,
            CircularOut: I,
            CircularInOut: Q,
            BackIn: E,
            BackOut: D,
            BackInOut: P,
            BounceIn: b,
            BounceOut: q,
            BounceInOut: A,
            ElasticIn: x,
            ElasticOut: O,
            ElasticInOut: z,
        };
    })()
),
    (function () {
        var t = pc.Application.getApplication();
        t &&
            ((t._tweenManager = new pc.TweenManager(t)),
            t.on("update", function (i) {
                t._tweenManager.update(i);
            }),
            (pc.Application.prototype.tween = function (t) {
                return new pc.Tween(t, this._tweenManager);
            }),
            (pc.Entity.prototype.tween = function (t) {
                var i = this._app.tween(t);
                return (i.entity = this), i;
            }));
    })();
var SpriteAnim = pc.createScript("spriteAnim");
SpriteAnim.attributes.add("speed", { type: "number", default: 1 }),
    SpriteAnim.attributes.add("startEvent", { type: "string", default: "start" }),
    SpriteAnim.attributes.add("stopEvent", { type: "string", default: "stop" }),
    SpriteAnim.attributes.add("finishEvent", { type: "string", default: "finish" }),
    (SpriteAnim.prototype.initialize = function () {
        var t = this.app;
        (this.time = 0),
            (this.frozen = !1),
            (this.paused = !1),
            (this.lastFrame = 0),
            t.on(
                this.startEvent,
                function () {
                    this.frozen = !1;
                },
                this
            ),
            t.on(
                this.stopEvent,
                function () {
                    this.frozen = !0;
                },
                this
            ),
            t.on(
                "game:pause",
                function () {
                    this.paused = !0;
                },
                this
            ),
            t.on(
                "game:unpause",
                function () {
                    this.paused = !1;
                },
                this
            );
    }),
    (SpriteAnim.prototype.update = function (t) {
        var i = this.app;
        if (!this.frozen && !this.paused) {
            this.time += t;
            for (
                var e = this.entity.getChildren(), s = Math.floor(this.time * this.speed) % e.length, n = 0;
                n < e.length;
                n++
            )
                e[n].enabled = s === n;
            0 === s && 0 === this.lastFrame && i.fire(this.finishEvent), (this.lastFrame = s);
        }
    }),
    (SpriteAnim.prototype.swap = function (t) {});
var CoinParticle = pc.createScript("coinParticle");
(CoinParticle.prototype.initialize = function () {
    this.particle_system = this.entity.particlesystem;
}),
    (CoinParticle.prototype.update = function (t) {}),
    (CoinParticle.prototype.stopEffect = function () {
        this.particle_system.stop();
    }),
    (CoinParticle.prototype.startEffect = function () {
        this.particle_system.reset(), this.particle_system.play();
    });
var StandardButterfly = pc.createScript("standardButterfly");
(StandardButterfly.prototype.initialize = function () {
    (this.facing = "left"), (this.refresh_timer = Math.round(pc.math.random(15, 30))), this.initButterfly();
}),
    (StandardButterfly.prototype.initButterfly = function () {
        (entity = this.app.root.findByName("3d Environment").findByName("fbx_LuckyC_ButterFly-003")),
            (this.butterfly = entity.clone()),
            (this.symbols_obj = this.app.root.findByName("Symbols")),
            this.symbols_obj.addChild(this.butterfly),
            (pos = this.butterfly.getPosition()),
            (x_val = pos.x),
            (y_val = pc.math.random(-2.5, 2.5)),
            (randomZ = Math.round(pc.math.random(0, 3))),
            0 === randomZ ? ((z_val = 0), (y_val = 0)) : 1 === randomZ ? (z_val = 4) : (z_val = 0),
            this.butterfly.setPosition(x_val, y_val, z_val),
            (this.butterfly.enabled = !0),
            (this.butterfly.animation.currentTime = 0),
            (this.butterfly.animation.speed = 0.7),
            this.butterfly.animation.play("fbx_LuckyC_ButterFly-003.json");
    }),
    (StandardButterfly.prototype.removeButterfly = function () {
        this.symbols_obj.removeChild(this.butterfly), this.butterfly.destroy();
    }),
    (StandardButterfly.prototype.repositionButterfly = function () {
        (rot = this.butterfly.getRotation()),
            "left" == this.facing
                ? ((this.facing = "right"), this.butterfly.setRotation(0, -180, 0))
                : ((this.facing = "left"), this.butterfly.setRotation(0, 180, 0));
    }),
    (StandardButterfly.prototype.update = function (t) {
        this.refresh_timer > 0 &&
            ((this.refresh_timer -= t),
            this.refresh_timer <= 0 &&
                (this.removeButterfly(),
                (this.refresh_timer = Math.round(pc.math.random(15, 30))),
                this.initButterfly()));
    });
var StandardButterfly2 = pc.createScript("standardButterfly2");
(StandardButterfly2.prototype.initialize = function () {
    (this.facing = "right"), (this.refresh_timer = Math.round(pc.math.random(15, 30))), this.initButterfly();
}),
    (StandardButterfly2.prototype.initButterfly = function () {
        (entity = this.app.root.findByName("3d Environment").findByName("fbx_LuckyC_ButterFly-005")),
            (this.butterfly = entity.clone()),
            (this.symbols_obj = this.app.root.findByName("Symbols")),
            this.symbols_obj.addChild(this.butterfly),
            (pos = this.butterfly.getPosition()),
            (x_val = pos.x),
            (y_val = pc.math.random(-2.5, 2.5)),
            (randomZ = Math.round(pc.math.random(0, 3))),
            0 === randomZ ? ((z_val = 0), (y_val = 0)) : 1 === randomZ ? (z_val = 4) : (z_val = 0),
            this.butterfly.setPosition(x_val, y_val, z_val),
            (this.butterfly.enabled = !0),
            (this.butterfly.animation.currentTime = 0),
            (this.butterfly.animation.speed = 0.7),
            this.butterfly.animation.play("fbx_LuckyC_ButterFly-005.json");
    }),
    (StandardButterfly2.prototype.removeButterfly = function () {
        this.symbols_obj.removeChild(this.butterfly), this.butterfly.destroy();
    }),
    (StandardButterfly2.prototype.repositionButterfly = function () {
        (rot = this.butterfly.getRotation()),
            "left" == this.facing
                ? ((this.facing = "right"), this.butterfly.setRotation(0, -180, 0))
                : ((this.facing = "left"), this.butterfly.setRotation(0, 180, 0));
    }),
    (StandardButterfly2.prototype.update = function (t) {
        this.refresh_timer > 0 &&
            ((this.refresh_timer -= t),
            this.refresh_timer <= 0 &&
                (this.removeButterfly(),
                (this.refresh_timer = Math.round(pc.math.random(15, 30))),
                this.initButterfly()));
    });
var StoppingButterfly = pc.createScript("stoppingButterfly");
(StoppingButterfly.prototype.initialize = function () {
    (this.facing = "right"),
        (this.refresh_timer = 30),
        (this.animation_phase = 1),
        (this.random_time = Math.round(pc.math.random(-15, -30))),
        this.initButterfly();
}),
    (StoppingButterfly.prototype.initButterfly = function () {
        (entity = this.app.root.findByName("3d Environment").findByName("fbx_LuckyC_ButterFly-004")),
            (this.butterfly = entity.clone()),
            (this.symbols_obj = this.app.root.findByName("Symbols")),
            this.symbols_obj.addChild(this.butterfly),
            (pos = this.butterfly.getPosition()),
            (x_val = pos.x),
            (y_val = pos.y),
            (z_val = pos.z),
            this.butterfly.setPosition(x_val, y_val, z_val),
            (this.butterfly.enabled = !0),
            (this.butterfly.animation.currentTime = 0),
            (this.butterfly.animation.speed = 0.7),
            this.butterfly.animation.play("fbx_LuckyC_ButterFly-004.json");
    }),
    (StoppingButterfly.prototype.removeButterfly = function () {
        this.symbols_obj.removeChild(this.butterfly), this.butterfly.destroy();
    }),
    (StoppingButterfly.prototype.repositionButterfly = function () {
        (rot = this.butterfly.getRotation()),
            "left" == this.facing
                ? ((this.facing = "right"), this.butterfly.setRotation(0, -180, 0))
                : ((this.facing = "left"), this.butterfly.setRotation(0, 180, 0));
    }),
    (StoppingButterfly.prototype.restartAnimation = function () {
        (this.animation_phase = 1), (this.refresh_timer = 30), this.initButterfly();
    }),
    (StoppingButterfly.prototype.update = function (t) {
        this.refresh_timer > 0 && 1 == this.animation_phase
            ? ((this.refresh_timer -= t),
              this.refresh_timer <= 28 && ((this.butterfly.animation.speed = 0.4), (this.animation_phase = 2)))
            : this.refresh_timer > 0 && 2 == this.animation_phase
              ? ((this.refresh_timer -= t),
                this.refresh_timer <= 20 && ((this.butterfly.animation.speed = 1), (this.animation_phase = 3)))
              : this.refresh_timer > 0 && 3 == this.animation_phase
                ? ((this.refresh_timer -= t),
                  this.refresh_timer <= 0 &&
                      (this.removeButterfly(),
                      (this.random_time = Math.round(pc.math.random(-15, -30))),
                      (this.animation_phase = 4)))
                : this.refresh_timer <= 0 &&
                  4 == this.animation_phase &&
                  ((this.refresh_timer -= t), this.refresh_timer <= this.random_time && this.restartAnimation());
    });
var LerpAndSlerpCamera = pc.createScript("lerpAndSlerpCamera");
LerpAndSlerpCamera.attributes.add("pointA", { type: "entity", title: "Point A" }),
    LerpAndSlerpCamera.attributes.add("pointB", { type: "entity", title: "Point B" }),
    LerpAndSlerpCamera.attributes.add("duration", { type: "number", default: 5, title: "Duration (Secs)" }),
    (LerpAndSlerpCamera.prototype.initialize = function () {
        (this.time = 0), (this.animate_camera = !1), (this.animation_state = 1);
    }),
    (LerpAndSlerpCamera.prototype.update = function (t) {
        if (this.animate_camera === !0) {
            (this.time += t), this.time > this.duration && (this.time -= this.duration), (this.animation_type = 1);
            var i = this.time / this.duration,
                e = this.entity.getRotation(),
                a = this.entity.getPosition();
            i >= 0.9
                ? ((this.animate_camera = !1),
                  (this.time = 0),
                  (this.animation_type = 1),
                  1 == this.animation_state ? (this.animation_state = 2) : (this.animation_state = 1))
                : 1 == this.animation_state
                  ? (e.slerp(this.pointA.getRotation(), this.pointB.getRotation(), i),
                    a.lerp(this.pointA.getPosition(), this.pointB.getPosition(), i),
                    this.entity.setRotation(e),
                    this.entity.setPosition(a))
                  : (e.slerp(this.pointB.getRotation(), this.pointA.getRotation(), i),
                    a.lerp(this.pointB.getPosition(), this.pointA.getPosition(), i),
                    this.entity.setRotation(e),
                    this.entity.setPosition(a));
        }
    });
var LerpAndSlerpCamera2 = pc.createScript("lerpAndSlerpCamera2");
LerpAndSlerpCamera2.attributes.add("pointA", { type: "entity", title: "Point A" }),
    LerpAndSlerpCamera2.attributes.add("pointB", { type: "entity", title: "Point B" }),
    LerpAndSlerpCamera2.attributes.add("duration", { type: "number", default: 5, title: "Duration (Secs)" }),
    (LerpAndSlerpCamera2.prototype.initialize = function () {
        (this.time = 0), (this.animate_camera = !1), (this.animation_state = 1);
    }),
    (LerpAndSlerpCamera2.prototype.update = function (t) {
        if (this.animate_camera === !0) {
            (this.time += t), this.time > this.duration && (this.time -= this.duration), (this.animation_type = 1);
            var i = this.time / this.duration,
                e = this.entity.getRotation(),
                a = this.entity.getPosition();
            i >= 0.9
                ? ((this.animate_camera = !1),
                  (this.time = 0),
                  (this.animation_type = 1),
                  1 == this.animation_state ? (this.animation_state = 2) : (this.animation_state = 1))
                : 1 == this.animation_state
                  ? (e.slerp(this.pointA.getRotation(), this.pointB.getRotation(), i),
                    a.lerp(this.pointA.getPosition(), this.pointB.getPosition(), i),
                    this.entity.setRotation(e),
                    this.entity.setPosition(a))
                  : (e.slerp(this.pointB.getRotation(), this.pointA.getRotation(), i),
                    a.lerp(this.pointB.getPosition(), this.pointA.getPosition(), i),
                    this.entity.setRotation(e),
                    this.entity.setPosition(a));
        }
    });
