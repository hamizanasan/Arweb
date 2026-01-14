import * as THREE from 'three';
import { ARButton } from 'three/addons/webxr/ARButton.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let container;
let camera, scene, renderer;
let controller;
let reticle;
let hitTestSource = null;
let hitTestSourceRequested = false;

// Variables for Galaxy Model
let model = null;
let mixers = []; 
let modelPlaced = false; 

init();
animate();

function init() {
    container = document.createElement('div');
    document.body.appendChild(container);

    // ===============================
    // 1. SCENE & CAMERA
    // ===============================
    scene = new THREE.Scene();
    
    // Perspective camera for AR
    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 20);

    // ===============================
    // 2. VIVID LIGHTING (As requested)
    // ===============================
    // Hemisphere Light: High Intensity
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xbbbbff, 1.2); 
    hemiLight.position.set(0, 50, 0);
    scene.add(hemiLight);

    // Directional Light: Strong source
    const dirLight = new THREE.DirectionalLight(0xffffff, 3.0); 
    dirLight.position.set(-5, 10, 7);
    scene.add(dirLight);

    // Ambient Light: Soft filler
    const ambient = new THREE.AmbientLight(0xffffff, 1.0);
    scene.add(ambient);

    // ===============================
    // 3. RENDERER & WEBXR
    // ===============================
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true; // Enable WebXR
    container.appendChild(renderer.domElement);

    // Add "Start AR" Button
    document.body.appendChild(ARButton.createButton(renderer, { requiredFeatures: ['hit-test'] }));

    // ===============================
    // 4. CONTROLLER (Tap to Place)
    // ===============================
    controller = renderer.xr.getController(0);
    controller.addEventListener('select', onSelect);
    scene.add(controller);

    // ===============================
    // 5. RETICLE (Targeting Ring)
    // ===============================
    reticle = new THREE.Mesh(
        new THREE.RingGeometry(0.15, 0.2, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x00ff00 }) // Green ring
    );
    reticle.matrixAutoUpdate = false;
    reticle.visible = false;
    scene.add(reticle);

    // ===============================
    // 6. LOAD GALAXY MODEL
    // ===============================
    const loader = new GLTFLoader();
    
    // Ensure this path matches where your file is located.
    // If main.js and galaxy.glb are in the same folder, use "./galaxy.glb"
    loader.load("./galaxy.glb", (gltf) => {
        
        model = gltf.scene;

        // Reset transform
        model.position.set(0, 0, 0);
        model.scale.set(0.2, 0.2, 0.2); // Adjust scale if galaxy is too big/small
        
        // Hide until user places it
        model.visible = false; 
        scene.add(model);

        // ===============================
        // AUTO-PLAY ANIMATIONS
        // ===============================
        // This grabs ANY animation inside the galaxy file and plays it.
        const mixer = new THREE.AnimationMixer(model);
        mixers.push(mixer);

        if (gltf.animations && gltf.animations.length > 0) {
            gltf.animations.forEach((clip) => {
                const action = mixer.clipAction(clip);
                action.play();
            });
        }

    }, undefined, (error) => {
        console.error("An error occurred loading the galaxy:", error);
    });

    window.addEventListener('resize', onWindowResize);
}

// ===============================
// TAP EVENT: PLACE MODEL
// ===============================
function onSelect() {
    // If reticle is showing and we haven't placed the model yet
    if (reticle.visible && !modelPlaced && model) {
        
        // Move model to Reticle position
        model.position.setFromMatrixPosition(reticle.matrix);
        
        // Optional: Make it face the user
        model.lookAt(camera.position.x, model.position.y, camera.position.z); 
        
        // Show model
        model.visible = true;
        modelPlaced = true;
        
        // Hide Reticle
        reticle.visible = false; 
    }
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// ===============================
// RENDER LOOP
// ===============================
function animate() {
    renderer.setAnimationLoop(render);
}

const clock = new THREE.Clock();

function render(timestamp, frame) {
    const delta = clock.getDelta();
    
    // Update Animation (Galaxy rotation/movement)
    mixers.forEach((m) => m.update(delta));

    // WebXR Hit Test Logic (Floor Detection)
    if (frame) {
        const referenceSpace = renderer.xr.getReferenceSpace();
        const session = renderer.xr.getSession();

        if (hitTestSourceRequested === false) {
            session.requestReferenceSpace('viewer').then((referenceSpace) => {
                session.requestHitTestSource({ space: referenceSpace }).then((source) => {
                    hitTestSource = source;
                });
            });
            session.addEventListener('end', () => {
                hitTestSourceRequested = false;
                hitTestSource = null;
            });
            hitTestSourceRequested = true;
        }

        if (hitTestSource) {
            const hitTestResults = frame.getHitTestResults(hitTestSource);

            // Show reticle if we hit the floor and haven't placed model yet
            if (hitTestResults.length > 0 && !modelPlaced) {
                const hit = hitTestResults[0];
                reticle.visible = true;
                reticle.matrix.fromArray(hit.getPose(referenceSpace).transform.matrix);
            } else {
                reticle.visible = false;
            }
        }
    }

    renderer.render(scene, camera);
}