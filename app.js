// Vertex Shader
var VSHADER_SOURCE = `
  attribute vec4 a_Position;
  uniform mat4 u_ModelMatrix;
  uniform mat4 u_GlobalRotation;
  void main() {
    gl_Position = u_GlobalRotation * u_ModelMatrix * a_Position;
  }
`;

// Fragment Shader
var FSHADER_SOURCE = `
  precision mediump float;
  uniform vec4 u_FragColor;
  void main() {
    gl_FragColor = u_FragColor;
  }
`;

// Globals
let gl;
let a_Position, u_ModelMatrix, u_GlobalRotation, u_FragColor;

// UI state — global rotation
// X-slider rotates around vertical (Y) axis = horizontal spin
// Y-slider rotates around horizontal (X) axis = vertical tilt
let g_globalAngleX = -20;
let g_globalAngleY = 15;

// Per-joint angles (every joint is slider-controllable)
let g_shoulderAngle = 0;   // right shoulder
let g_elbowAngle = 0;      // right elbow
let g_wristAngle = 0;      // right wrist
let g_lShoulderAngle = 0;  // left shoulder
let g_lElbowAngle = 0;     // left elbow
let g_rHipAngle = 0;       // right hip
let g_lHipAngle = 0;       // left hip
let g_headAngle = 0;       // head tilt

// Animation state
let g_isAnimating = true;
let g_isPoked = false;
let g_pokeStart = 0;
let g_startTime = performance.now() / 1000.0;
let g_time = 0;

// Decorative animation flair (not joints — just ear wiggle)
let g_earWiggle = 0;

// Performance
let g_lastFrameTime = performance.now();
let g_fpsAccum = 0;
let g_fpsFrames = 0;

// Buffers
let g_cubeBuffer, g_cubeIndexBuffer;
let g_sphereBuffer, g_sphereIndexBuffer, g_sphereIndexCount = 0;

function main() {
    let canvas = document.getElementById('webgl');
    gl = getWebGLContext(canvas);
    if (!gl) { console.log('Failed to get the rendering context for WebGL'); return; }

    if (!initShaders(gl, VSHADER_SOURCE, FSHADER_SOURCE)) {
        console.log('Failed to initialize shaders.'); return;
    }

    gl.enable(gl.DEPTH_TEST);

    a_Position = gl.getAttribLocation(gl.program, 'a_Position');
    u_ModelMatrix = gl.getUniformLocation(gl.program, 'u_ModelMatrix');
    u_GlobalRotation = gl.getUniformLocation(gl.program, 'u_GlobalRotation');
    u_FragColor = gl.getUniformLocation(gl.program, 'u_FragColor');

    initCubeBuffer();
    initSphereBuffer(12, 12);

    setupUIControls(canvas);

    requestAnimationFrame(tick);
}

// ==========================================
// GEOMETRY
// ==========================================

function initCubeBuffer() {
    let vertices = new Float32Array([
        0.5, 0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, // front
        0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, // right
        0.5, 0.5, 0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, // up
        -0.5, 0.5, 0.5, -0.5, 0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, // left
        -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5, // down
        0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5  // back
    ]);

    let indices = new Uint8Array([
        0, 1, 2, 0, 2, 3,
        4, 5, 6, 4, 6, 7,
        8, 9, 10, 8, 10, 11,
        12, 13, 14, 12, 14, 15,
        16, 17, 18, 16, 18, 19,
        20, 21, 22, 20, 22, 23
    ]);

    g_cubeBuffer = gl.createBuffer();
    g_cubeIndexBuffer = gl.createBuffer();

    gl.bindBuffer(gl.ARRAY_BUFFER, g_cubeBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g_cubeIndexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
}

// Generate a UV sphere — the non-cube primitive (used for the nose)
function initSphereBuffer(latBands, longBands) {
    let positions = [];
    let indices = [];

    for (let lat = 0; lat <= latBands; lat++) {
        let theta = lat * Math.PI / latBands;
        let sinT = Math.sin(theta), cosT = Math.cos(theta);
        for (let lon = 0; lon <= longBands; lon++) {
            let phi = lon * 2 * Math.PI / longBands;
            let x = Math.cos(phi) * sinT;
            let y = cosT;
            let z = Math.sin(phi) * sinT;
            positions.push(0.5 * x, 0.5 * y, 0.5 * z);
        }
    }
    for (let lat = 0; lat < latBands; lat++) {
        for (let lon = 0; lon < longBands; lon++) {
            let first = lat * (longBands + 1) + lon;
            let second = first + longBands + 1;
            indices.push(first, second, first + 1);
            indices.push(second, second + 1, first + 1);
        }
    }
    g_sphereIndexCount = indices.length;

    g_sphereBuffer = gl.createBuffer();
    g_sphereIndexBuffer = gl.createBuffer();

    gl.bindBuffer(gl.ARRAY_BUFFER, g_sphereBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g_sphereIndexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
}

function drawCube(matrix, color) {
    gl.uniformMatrix4fv(u_ModelMatrix, false, matrix.elements);
    gl.uniform4f(u_FragColor, color[0], color[1], color[2], color[3]);

    gl.bindBuffer(gl.ARRAY_BUFFER, g_cubeBuffer);
    gl.vertexAttribPointer(a_Position, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(a_Position);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g_cubeIndexBuffer);
    gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_BYTE, 0);
}

function drawSphere(matrix, color) {
    gl.uniformMatrix4fv(u_ModelMatrix, false, matrix.elements);
    gl.uniform4f(u_FragColor, color[0], color[1], color[2], color[3]);

    gl.bindBuffer(gl.ARRAY_BUFFER, g_sphereBuffer);
    gl.vertexAttribPointer(a_Position, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(a_Position);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g_sphereIndexBuffer);
    gl.drawElements(gl.TRIANGLES, g_sphereIndexCount, gl.UNSIGNED_SHORT, 0);
}

// ==========================================
// SCENE
// ==========================================

// Koala palette
const C_FUR       = [0.62, 0.63, 0.66, 1.0]; // soft gray
const C_FUR_DARK  = [0.45, 0.46, 0.49, 1.0]; // limbs
const C_BELLY     = [0.93, 0.93, 0.92, 1.0]; // off-white chest
const C_EAR_OUT   = [0.55, 0.56, 0.59, 1.0]; // outer ear
const C_EAR_IN    = [0.95, 0.78, 0.82, 1.0]; // pink inner ear
const C_NOSE      = [0.10, 0.09, 0.10, 1.0]; // black nose
const C_EYE       = [0.05, 0.05, 0.05, 1.0]; // black eye
const C_EYE_HL    = [1.0, 1.0, 1.0, 1.0];
const C_PAW       = [0.30, 0.30, 0.32, 1.0]; // dark paw

function renderScene() {
    gl.clearColor(0.53, 0.81, 0.92, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    let globalRot = new Matrix4();
    // X slider = horizontal spin (around Y axis); Y slider = vertical tilt (around X axis)
    globalRot.rotate(g_globalAngleX, 0, 1, 0);
    globalRot.rotate(g_globalAngleY, 1, 0, 0);
    globalRot.scale(0.55, 0.55, 0.55);
    gl.uniformMatrix4fv(u_GlobalRotation, false, globalRot.elements);

    let root = new Matrix4();
    root.translate(0, -0.05, 0);

    // ===== BODY (root) =====
    let body = new Matrix4(root);
    let bodyDraw = new Matrix4(body);
    bodyDraw.scale(0.85, 1.05, 0.7);
    drawCube(bodyDraw, C_FUR);

    // White belly patch — slightly in front of body
    let belly = new Matrix4(body);
    belly.translate(0, -0.05, 0.36);
    belly.scale(0.55, 0.7, 0.02);
    drawCube(belly, C_BELLY);

    // ===== HEAD (child of body) — slider-controlled tilt =====
    let head = new Matrix4(body);
    head.translate(0, 0.78, 0);
    head.rotate(g_headAngle, 1, 0, 0);

    let headDraw = new Matrix4(head);
    headDraw.scale(1.05, 0.95, 0.95);
    drawCube(headDraw, C_FUR);

    // ===== EARS (children of head) — iconic koala fluff =====
    drawEar(head, +1);
    drawEar(head, -1);

    // ===== FACE: nose (sphere = non-cube primitive), eyes =====
    let nose = new Matrix4(head);
    nose.translate(0, -0.05, 0.5);
    nose.scale(0.4, 0.32, 0.3);
    drawSphere(nose, C_NOSE);

    // bridge of nose (small black bar going up)
    let noseBridge = new Matrix4(head);
    noseBridge.translate(0, 0.13, 0.49);
    noseBridge.scale(0.18, 0.22, 0.04);
    drawCube(noseBridge, C_NOSE);

    // Eyes
    let eyeL = new Matrix4(head);
    eyeL.translate(-0.28, 0.12, 0.48);
    eyeL.scale(0.13, 0.13, 0.05);
    drawSphere(eyeL, C_EYE);

    let eyeR = new Matrix4(head);
    eyeR.translate(0.28, 0.12, 0.48);
    eyeR.scale(0.13, 0.13, 0.05);
    drawSphere(eyeR, C_EYE);

    // tiny eye highlights
    let hlL = new Matrix4(head);
    hlL.translate(-0.25, 0.15, 0.51);
    hlL.scale(0.04, 0.04, 0.02);
    drawSphere(hlL, C_EYE_HL);
    let hlR = new Matrix4(head);
    hlR.translate(0.31, 0.15, 0.51);
    hlR.scale(0.04, 0.04, 0.02);
    drawSphere(hlR, C_EYE_HL);

    // ===== RIGHT ARM (3-level: shoulder -> elbow -> wrist) =====
    // Slider/animation-controlled chain — rubric requirement
    let armR = new Matrix4(body);
    armR.translate(0.42, 0.35, 0.05);
    armR.rotate(g_shoulderAngle, 0, 0, 1); // shoulder
    armR.rotate(20, 1, 0, 0);

    let upperR = new Matrix4(armR);
    upperR.translate(0.18, -0.18, 0);
    upperR.rotate(-25, 0, 0, 1);
    let upperRDraw = new Matrix4(upperR);
    upperRDraw.scale(0.18, 0.42, 0.22);
    drawCube(upperRDraw, C_FUR_DARK);

    // elbow base at bottom of upper arm
    let elbowR = new Matrix4(upperR);
    elbowR.translate(0, -0.22, 0);
    elbowR.rotate(g_elbowAngle, 0, 0, 1);

    let lowerR = new Matrix4(elbowR);
    lowerR.translate(0, -0.18, 0);
    let lowerRDraw = new Matrix4(lowerR);
    lowerRDraw.scale(0.16, 0.36, 0.2);
    drawCube(lowerRDraw, C_FUR_DARK);

    // wrist at bottom of lower arm
    let wristR = new Matrix4(lowerR);
    wristR.translate(0, -0.2, 0);
    wristR.rotate(g_wristAngle, 0, 0, 1);

    let pawR = new Matrix4(wristR);
    pawR.translate(0, -0.1, 0);
    let pawRDraw = new Matrix4(pawR);
    pawRDraw.scale(0.18, 0.16, 0.22);
    drawCube(pawRDraw, C_PAW);

    // ===== LEFT ARM (slider-controlled shoulder + elbow) =====
    let armL = new Matrix4(body);
    armL.translate(-0.42, 0.35, 0.05);
    armL.rotate(-g_lShoulderAngle, 0, 0, 1);
    armL.rotate(20, 1, 0, 0);

    let upperL = new Matrix4(armL);
    upperL.translate(-0.18, -0.18, 0);
    upperL.rotate(25, 0, 0, 1);
    let upperLDraw = new Matrix4(upperL);
    upperLDraw.scale(0.18, 0.42, 0.22);
    drawCube(upperLDraw, C_FUR_DARK);

    let elbowL = new Matrix4(upperL);
    elbowL.translate(0, -0.22, 0);
    elbowL.rotate(-g_lElbowAngle, 0, 0, 1);

    let lowerL = new Matrix4(elbowL);
    lowerL.translate(0, -0.18, 0);
    let lowerLDraw = new Matrix4(lowerL);
    lowerLDraw.scale(0.16, 0.36, 0.2);
    drawCube(lowerLDraw, C_FUR_DARK);

    let pawL = new Matrix4(lowerL);
    pawL.translate(0, -0.2, 0);
    let pawLDraw = new Matrix4(pawL);
    pawLDraw.scale(0.18, 0.16, 0.22);
    drawCube(pawLDraw, C_PAW);

    // ===== LEGS (slider-controlled hips) =====
    drawLeg(body, +1, g_rHipAngle);
    drawLeg(body, -1, g_lHipAngle);
}

function drawEar(headMat, side) {
    // Outer fluffy ear
    let ear = new Matrix4(headMat);
    ear.translate(side * 0.5, 0.5, 0);
    ear.rotate(side * 12 + g_earWiggle * 8, 0, 0, 1);

    let earOuter = new Matrix4(ear);
    earOuter.scale(0.5, 0.45, 0.5);
    drawSphere(earOuter, C_EAR_OUT);

    // Pink inner ear
    let earInner = new Matrix4(ear);
    earInner.translate(0, -0.02, 0.18);
    earInner.scale(0.32, 0.3, 0.18);
    drawSphere(earInner, C_EAR_IN);
}

function drawLeg(bodyMat, side, swing) {
    let leg = new Matrix4(bodyMat);
    leg.translate(side * 0.28, -0.55, 0);
    leg.rotate(swing, 1, 0, 0);

    let upper = new Matrix4(leg);
    upper.translate(0, -0.18, 0);
    let upperDraw = new Matrix4(upper);
    upperDraw.scale(0.32, 0.36, 0.32);
    drawCube(upperDraw, C_FUR_DARK);

    // foot — chunky paw at bottom
    let foot = new Matrix4(upper);
    foot.translate(0, -0.22, 0.05);
    let footDraw = new Matrix4(foot);
    footDraw.scale(0.3, 0.16, 0.4);
    drawCube(footDraw, C_PAW);
}

// ==========================================
// ANIMATION
// ==========================================

function tick() {
    g_time = performance.now() / 1000.0 - g_startTime;

    // FPS — averaged over 10 frames so the number is readable
    let now = performance.now();
    let dt = now - g_lastFrameTime;
    g_lastFrameTime = now;
    g_fpsAccum += dt;
    g_fpsFrames++;
    if (g_fpsFrames >= 10) {
        let fps = 1000 / (g_fpsAccum / g_fpsFrames);
        document.getElementById('fpsDisplay').innerText = `FPS: ${Math.floor(fps)} (Goal: >10)`;
        g_fpsAccum = 0;
        g_fpsFrames = 0;
    }

    updateAnimationAngles();
    renderScene();
    requestAnimationFrame(tick);
}

function updateAnimationAngles() {
    if (g_isPoked) {
        let t = (performance.now() / 1000.0) - g_pokeStart;
        if (t > 1.2) {
            g_isPoked = false;
        } else {
            g_shoulderAngle  = 90 + 30 * Math.sin(t * 12);
            g_elbowAngle     = -60;
            g_wristAngle     = 30 * Math.sin(t * 18);
            g_lShoulderAngle = 90 + 30 * Math.sin(t * 12 + Math.PI);
            g_lElbowAngle    = -60;
            g_rHipAngle      = 8 * Math.sin(t * 14);
            g_lHipAngle      = -8 * Math.sin(t * 14);
            g_headAngle      = 18 * Math.sin(t * 15);
            g_earWiggle      = Math.sin(t * 20);
            syncSliders();
            return;
        }
    }

    if (g_isAnimating) {
        g_shoulderAngle  = 8 * Math.sin(g_time * 1.5);
        g_elbowAngle     = -10 + 6 * Math.sin(g_time * 1.5 + 0.4);
        g_wristAngle     = 4 * Math.sin(g_time * 3);
        g_lShoulderAngle = 8 * Math.sin(g_time * 1.5 + Math.PI);
        g_lElbowAngle    = -10 + 6 * Math.sin(g_time * 1.5 + Math.PI + 0.4);
        g_rHipAngle      = 5 * Math.sin(g_time * 1.2);
        g_lHipAngle      = -5 * Math.sin(g_time * 1.2);
        g_headAngle      = 6 * Math.sin(g_time * 1.8);
        g_earWiggle      = 0.2 * Math.sin(g_time * 2.5);
        syncSliders();
    } else {
        g_shoulderAngle  = parseFloat(document.getElementById('shoulderSlide').value);
        g_elbowAngle     = parseFloat(document.getElementById('elbowSlide').value);
        g_wristAngle     = parseFloat(document.getElementById('wristSlide').value);
        g_lShoulderAngle = parseFloat(document.getElementById('lShoulderSlide').value);
        g_lElbowAngle    = parseFloat(document.getElementById('lElbowSlide').value);
        g_rHipAngle      = parseFloat(document.getElementById('rHipSlide').value);
        g_lHipAngle      = parseFloat(document.getElementById('lHipSlide').value);
        g_headAngle      = parseFloat(document.getElementById('headSlide').value);
        g_earWiggle = 0;
    }
}

function syncSliders() {
    document.getElementById('shoulderSlide').value  = g_shoulderAngle;
    document.getElementById('elbowSlide').value     = g_elbowAngle;
    document.getElementById('wristSlide').value     = g_wristAngle;
    document.getElementById('lShoulderSlide').value = g_lShoulderAngle;
    document.getElementById('lElbowSlide').value    = g_lElbowAngle;
    document.getElementById('rHipSlide').value      = g_rHipAngle;
    document.getElementById('lHipSlide').value      = g_lHipAngle;
    document.getElementById('headSlide').value      = g_headAngle;
}

// ==========================================
// UI
// ==========================================

function setupUIControls(canvas) {
    document.getElementById('animOnBtn').onclick  = () => { g_isAnimating = true; };
    document.getElementById('animOffBtn').onclick = () => { g_isAnimating = false; };

    document.getElementById('angleXSlide').addEventListener('input', function () { g_globalAngleX = parseFloat(this.value); });
    document.getElementById('angleYSlide').addEventListener('input', function () { g_globalAngleY = parseFloat(this.value); });
    document.getElementById('angleXSlide').value = g_globalAngleX;
    document.getElementById('angleYSlide').value = g_globalAngleY;

    let dragging = false, lastX = -1, lastY = -1;

    canvas.onmousedown = function (ev) {
        if (ev.shiftKey) {
            g_isPoked = true;
            g_pokeStart = performance.now() / 1000.0;
            return;
        }
        let rect = ev.target.getBoundingClientRect();
        let x = ev.clientX, y = ev.clientY;
        if (rect.left <= x && x < rect.right && rect.top <= y && y < rect.bottom) {
            lastX = x; lastY = y; dragging = true;
        }
    };

    canvas.onmouseup = function () { dragging = false; };
    canvas.onmouseleave = function () { dragging = false; };

    canvas.onmousemove = function (ev) {
        if (!dragging) return;
        let factor = 100 / canvas.height;
        let dx = factor * (ev.clientX - lastX);
        let dy = factor * (ev.clientY - lastY);
        g_globalAngleX = Math.max(Math.min(g_globalAngleX + dy, 90.0), -90.0);
        g_globalAngleY = g_globalAngleY + dx;
        document.getElementById('angleXSlide').value = g_globalAngleX;
        document.getElementById('angleYSlide').value = g_globalAngleY;
        lastX = ev.clientX;
        lastY = ev.clientY;
    };
}
