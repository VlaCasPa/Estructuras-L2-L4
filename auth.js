// --- CONFIGURACIÓN DE FIREBASE (PROYECTO CENTRAL: MetroL2-IAM-Central) ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, signInWithPopup, GoogleAuthProvider, signInWithEmailAndPassword, onAuthStateChanged, signOut, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyC1XakVAZLUDq3-240Q_KoYYPU5JKCTjzs",
    authDomain: "metrol2-iam-central.firebaseapp.com",
    projectId: "metrol2-iam-central",
    storageBucket: "metrol2-iam-central.firebasestorage.app",
    messagingSenderId: "78845391762",
    appId: "1:78845391762:web:d64611cd7c4ef65a24074b"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

const REPO_ACTUAL = "Estructuras-L2-L4";
const STORAGE_KEY_DISCLAIMER = "ccm2l_estructuras_l2_l4_disclaimer_accepted_v1";
let usuarioActualGlobal = null;
let mapaInicializadoGlobal = false;
let globalStructuresData = []; // Datos globales para las tablas dinámicas del Dashboard

const tunnelDefinitions = [
  { tunnel: 'TBM 2', startId: 'E01', endId: 'E04', branch: 'L2', obra: '807', labelEnd: 'E04' },
  { tunnel: 'TBM 2', startId: 'E4-01', endId: 'FIN_L4', branch: 'L4', obra: '807', labelEnd: 'Fin L4' },
  { tunnel: 'TBM 1', startId: 'E04', endId: 'E19', branch: 'L2', obra: '801', labelEnd: 'E19' },
  { tunnel: 'NATM', startId: 'E19', endId: 'FIN_L2', branch: 'L2', obra: '804', labelEnd: 'Fin L2' },
  { tunnel: 'TR PTSA', startId: 'E24', endId: 'PTSA', branch: 'L2', obra: '804', labelEnd: 'PTSA' }
];

setPersistence(auth, browserLocalPersistence).catch(console.warn);

document.addEventListener("DOMContentLoaded", () => {
    // Evitar que clics en el selector de mapa se propaguen al mapa Leaflet
    const switcher = document.getElementById('map-layer-switcher');
    if (switcher && window.L) {
        L.DomEvent.disableClickPropagation(switcher);
    }

    onAuthStateChanged(auth, async (user) => {
        if (user) {
            usuarioActualGlobal = user;
            ocultarModalLogin();
            await validarPermisosYDisclaimer(user);
        } else {
            usuarioActualGlobal = null;
            mostrarModalLogin();
        }
    });
    
    iniciarContadorUsuariosEnLinea();
});

// --- MÓDULO DE PRESENCIA Y CONTEO DE USUARIOS EN LÍNEA ---
function iniciarContadorUsuariosEnLinea() {
    const clientId = 'user_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now();
    const presenciaRef = doc(db, "repositorios_presencia", REPO_ACTUAL, "usuarios_activos", clientId);

    async function enviarLatido() {
        try {
            await setDoc(presenciaRef, {
                ultima_conexion: serverTimestamp(),
                dispositivo: navigator.userAgent
            }, { merge: true });
        } catch (e) {
            console.warn("No se pudo actualizar presencia:", e);
        }
    }

    enviarLatido();
    const heartbeatInterval = setInterval(enviarLatido, 20000);

    const activosRef = collection(db, "repositorios_presencia", REPO_ACTUAL, "usuarios_activos");
    onSnapshot(activosRef, (snapshot) => {
        let count = 0;
        const ahora = Date.now();
        snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.ultima_conexion) {
                const timestampServidor = data.ultima_conexion.toMillis ? data.ultima_conexion.toMillis() : ahora;
                if ((ahora - timestampServidor) < 45000) {
                    count++;
                }
            } else {
                count++;
            }
        });

        const spanCount = document.getElementById('online-count');
        if (spanCount) {
            spanCount.textContent = Math.max(1, count);
        }
    });

    window.addEventListener('beforeunload', () => {
        navigator.sendBeacon ? null : clearInterval(heartbeatInterval);
    });
}

// --- FUNCIONES DEL DASHBOARD GERENCIAL (DATA-DRIVEN) ---
window.abrirDashboardGerencial = function() {
    poblarDatosDashboardGerencial();
    const modal = document.getElementById('dashboard-modal');
    if (modal) modal.style.display = 'flex';
};

window.cerrarDashboardGerencial = function() {
    const modal = document.getElementById('dashboard-modal');
    if (modal) modal.style.display = 'none';
};

function poblarDatosDashboardGerencial() {
    const cardsContainer = document.getElementById('dashCardsContainer');
    const tableObrasBody = document.getElementById('dashTableObrasBody');
    const tableTunelesBody = document.getElementById('dashTableTunelesBody');
    if (!cardsContainer || !tableObrasBody || !tableTunelesBody) return;

    // 1. Agrupar estructuras reales por Obra y Línea
    const obraGroupMap = {};
    globalStructuresData.forEach(item => {
        const obra = item.OBRA || 'S/N';
        const linea = item.LINEA || 'General';
        const key = obra + "_" + linea;
        if (!obraGroupMap[key]) {
            obraGroupMap[key] = { obra: obra, linea: linea, ids: [] };
        }
        obraGroupMap[key].ids.push(item.ID);
    });

    const totalEstructuras = globalStructuresData.length;
    const totalObrasUnicas = [...new Set(globalStructuresData.map(i => i.OBRA).filter(Boolean))].length;
    const totalTuneles = tunnelDefinitions.length;

    // 2. Renderizar KPIs
    cardsContainer.innerHTML = `
        <div class="dash-card">
            <div class="dash-card-label">Total Estructuras Registradas</div>
            <div class="dash-card-value">${totalEstructuras} Unidades</div>
        </div>
        <div class="dash-card success">
            <div class="dash-card-label">Códigos de Obra Activos</div>
            <div class="dash-card-value">${totalObrasUnicas} Obras</div>
        </div>
        <div class="dash-card warning">
            <div class="dash-card-label">Trazos de Túneles Configurados</div>
            <div class="dash-card-value">${totalTuneles} Tramos</div>
        </div>
    `;

    // 3. Renderizar Tabla de Estructuras por Obra y Línea
    tableObrasBody.innerHTML = '';
    const sortedKeys = Object.keys(obraGroupMap).sort();
    sortedKeys.forEach(key => {
        const group = obraGroupMap[key];
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><b>Obra ${group.obra}</b></td>
            <td>${group.linea}</td>
            <td><b>${group.ids.length}</b> unids.</td>
            <td style="font-size: 0.68rem; color: #475569;">${group.ids.join(', ')}</td>
        `;
        tableObrasBody.appendChild(tr);
    });

    // 4. Renderizar Tabla de Túneles
    tableTunelesBody.innerHTML = '';
    tunnelDefinitions.forEach(t => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><b>${t.tunnel}</b></td>
            <td>${t.startId}</td>
            <td>${t.labelEnd}</td>
            <td>${t.branch}</td>
            <td><b>Obra ${t.obra}</b></td>
        `;
        tableTunelesBody.appendChild(tr);
    });
}

window.loginConGoogle = async function() {
    try {
        await signInWithPopup(auth, googleProvider);
    } catch (err) {
        console.error("Error en Google Auth:", err);
        alert("No se pudo completar el inicio de sesión con Google.");
    }
};

window.loginConCorreoPassword = async function() {
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value.trim();

    if (!email || !password) {
        alert("Por favor ingrese su correo corporativo y contraseña.");
        return;
    }

    try {
        await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
        console.error("Error en Login corporativo:", err);
        alert("Credenciales incorrectas o usuario no registrado.");
    }
};

function mostrarModalLogin() {
    const modal = document.getElementById('login-modal');
    if (modal) modal.style.display = 'flex';
}

function ocultarModalLogin() {
    const modal = document.getElementById('login-modal');
    if (modal) modal.style.display = 'none';
}

async function validarPermisosYDisclaimer(user) {
    const emailUser = user.email.toLowerCase().trim();

    if (emailUser === "zebaxx@gmail.com" || emailUser === "vcasasp@ccmetrolima.com" || emailUser === "permisosccm2l@gmail.com" || emailUser === "tnoriega.arq@gmail.com") {
        verificarDisclaimerUsuario();
        inicializarAplicacionMapaSiEsNecesario();
        return;
    }

    try {
        const docRef = doc(db, "usuarios", emailUser);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
            const datosUsuario = docSnap.data();
            const esAdmin = datosUsuario.es_admin || false;
            const reposPermitidos = datosUsuario.repositorios_permitidos || datosUsuario.permisos_escritura || [];

            let usuarioAutorizado = (esAdmin || reposPermitidos.includes("todos") || reposPermitidos.includes(REPO_ACTUAL));

            if (usuarioAutorizado) {
                verificarDisclaimerUsuario();
                inicializarAplicacionMapaSiEsNecesario();
            } else {
                restringirAccesoNoAutorizado();
            }
        } else {
            restringirAccesoNoAutorizado();
        }
    } catch (error) {
        console.error("Error al validar contra Firestore:", error);
        restringirAccesoNoAutorizado();
    }
}

function verificarDisclaimerUsuario() {
    if (!localStorage.getItem(STORAGE_KEY_DISCLAIMER)) {
        mostrarDisclaimer();
    } else {
        ocultarDisclaimer();
    }
}

async function restringirAccesoNoAutorizado() {
    alert("No cuenta con autorización para acceder a este repositorio. Consulte con el administrador.");
    await signOut(auth);
    window.location.href = "https://github.com";
}

function mostrarDisclaimer() {
    const modal = document.getElementById('disclaimer-modal');
    if (modal) modal.style.display = 'flex';
}

function ocultarDisclaimer() {
    const modal = document.getElementById('disclaimer-modal');
    if (modal) {
        modal.style.opacity = '0';
        modal.style.transition = 'opacity 0.3s ease';
        setTimeout(() => { modal.style.display = 'none'; }, 300);
    }
}

window.aceptarDisclaimer = async function() {
    if (!usuarioActualGlobal) return;
    const emailUser = usuarioActualGlobal.email.toLowerCase().trim();
    localStorage.setItem(STORAGE_KEY_DISCLAIMER, "true");

    try {
        const discRef = doc(db, "aceptaciones_disclaimer", emailUser);
        await setDoc(discRef, {
            email: emailUser,
            aceptado: true,
            repositorio: REPO_ACTUAL,
            fecha_aceptacion: serverTimestamp(),
            dispositivo: navigator.userAgent
        }, { merge: true });

        ocultarDisclaimer();
    } catch (err) {
        console.error("Error al registrar aceptación en Firestore:", err);
        ocultarDisclaimer();
    }
};

// --- LÓGICA DE MAPA, ESTRUCTURAS Y TÚNELES ---
function inicializarAplicacionMapa() {
    const SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQOJZ3-HTVbEGff5qSi85ljxanEgzPkM4AxacQgE-slHciuSB0AYB7Mdz8ia8WIbcHSmA5QPramorj6/pub?gid=0&single=true&output=csv";
    
    const pastelColors = [
      '#fecdd3', '#fed7aa', '#fef08a', '#bbf7d0', '#99f6e4', 
      '#bae6fd', '#c7d2fe', '#f5d0fe', '#fbcfe8', '#e2e8f0', '#ffedd5'
    ];
    const districtColorMap = {};
    let colorIndex = 0;

    function getDistrictColor(district) {
      if (!district) return '#e2e8f0';
      if (!districtColorMap[district]) {
        districtColorMap[district] = pastelColors[colorIndex % pastelColors.length];
        colorIndex++;
      }
      return districtColorMap[district];
    }

    const map = L.map('map', { zoomControl: false }).setView([-12.0464, -77.0428], 12);
    L.control.zoom({ position: 'topright' }).addTo(map);

    // Capas base de Google Maps: Mapa Vial (Gris) y Satelital Híbrido (Tenue)
    const grayTileLayer = L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      attribution: '&copy; Google Maps'
    });

    const satelliteTileLayer = L.tileLayer('https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      attribution: '&copy; Google Satellite'
    });

    // Iniciar en modo Mapa Gris por defecto
    grayTileLayer.addTo(map);

    // Función global para alternar entre Mapa Gris y Satélite Tenue
    window.cambiarVistaMapa = function(modo) {
      const mapEl = document.getElementById('map');
      const btnGray = document.getElementById('btn-map-gray');
      const btnSat = document.getElementById('btn-map-sat');

      if (modo === 'satellite') {
        if (map.hasLayer(grayTileLayer)) map.removeLayer(grayTileLayer);
        if (!map.hasLayer(satelliteTileLayer)) satelliteTileLayer.addTo(map);
        if (mapEl) mapEl.classList.add('satellite-mode');
        if (btnGray) btnGray.classList.remove('active');
        if (btnSat) btnSat.classList.add('active');
      } else {
        if (map.hasLayer(satelliteTileLayer)) map.removeLayer(satelliteTileLayer);
        if (!map.hasLayer(grayTileLayer)) grayTileLayer.addTo(map);
        if (mapEl) mapEl.classList.remove('satellite-mode');
        if (btnSat) btnSat.classList.remove('active');
        if (btnGray) btnGray.classList.add('active');
      }
    };

    let polygonsLayer = L.layerGroup().addTo(map);
    let linesLayer = L.layerGroup().addTo(map);
    let tunnelsLayer = L.layerGroup().addTo(map);
    let markersLayer = L.layerGroup().addTo(map);

    let allStructures = [];
    let structuresMap = new Map();
    let tableRowsMap = new Map();
    let globalLineasGeoJson = null;

    function getTunnelColorByObra(obra) {
      const obraTunnelColors = {
        '801': '#3b82f6', // Azul brillante (Obra 801)
        '804': '#f59e0b', // Ámbar / Naranja (Obra 804)
        '807': '#10b981'  // Verde esmeralda (Obra 807)
      };
      return obraTunnelColors[obra] || '#8b5cf6';
    }

    fetch('DISTRITOS.geojson')
      .then(res => res.json())
      .then(data => {
        renderDistricts(data);
      })
      .catch(err => console.error("Error al cargar DISTRITOS.geojson:", err));

    function renderDistricts(geojson) {
      polygonsLayer.clearLayers();
      L.geoJSON(geojson, {
        style: function(feature) {
          const distrito = feature.properties.DISTRITO || '';
          return {
            fillColor: getDistrictColor(distrito),
            weight: 1.5,
            opacity: 0.8,
            color: '#64748b',
            fillOpacity: 0.25
          };
        },
        onEachFeature: function(feature, layer) {
          const distrito = feature.properties.DISTRITO;
          if (distrito) {
            const center = layer.getBounds().getCenter();
            L.marker(center, {
              icon: L.divIcon({
                className: 'district-label',
                html: `<div>${distrito}</div>`,
                iconSize: [120, 20]
              })
            }).addTo(polygonsLayer);
          }
        }
      }).addTo(polygonsLayer);
    }

    fetch('Lineas.geojson')
      .then(res => res.json())
      .then(data => {
        globalLineasGeoJson = data;
        renderLines(data);
        if (allStructures.length > 0) {
          renderTunnelsTableAndGeometry();
        }
      })
      .catch(err => console.log("Aviso: El archivo Lineas.geojson se cargará desde la raíz."));

    function renderLines(geojson) {
      linesLayer.clearLayers();
      L.geoJSON(geojson, {
        style: function(feature) {
          const linea = String(feature.properties.LINEA || '').trim();
          let colorLine = '#1A6B11';
          if (linea === '4' || linea.includes('4')) {
            colorLine = '#1C6873';
          } else if (linea === '2' || linea.includes('2')) {
            colorLine = '#1A6B11';
          }
          return {
            color: colorLine,
            weight: 7,
            opacity: 0.9,
            smoothFactor: 1.2
          };
        }
      }).addTo(linesLayer);
    }

    Papa.parse(SHEET_CSV_URL, {
      download: true,
      header: true,
      skipEmptyLines: true,
      complete: function(results) {
        allStructures = results.data.map(row => {
          const cleanRow = {};
          Object.keys(row).forEach(key => {
            const cleanKey = key.replace(/^\uFEFF/, '').trim();
            cleanRow[cleanKey] = row[key];
          });

          const idVal = cleanRow['ID'] || '';
          const tipoVal = cleanRow['Tipo'] || '';
          const nombreVal = cleanRow['Nombre'] || '';
          const lineaVal = cleanRow['Linea'] || '';
          const obraVal = cleanRow['Obra'] || '';
          const provVal = cleanRow['Provincia'] || '';
          const distVal = cleanRow['Distrito'] || '';
          
          const rawLat = String(cleanRow['Latitud'] || '0').trim().replace(',', '.');
          const rawLong = String(cleanRow['Longitud'] || '0').trim().replace(',', '.');

          return {
            ID: String(idVal).trim(),
            TIPO: String(tipoVal).trim(),
            NOMBRE: String(nombreVal).trim(),
            LINEA: String(lineaVal).trim(),
            OBRA: String(obraVal).trim(),
            PROVINCIA: String(provVal).trim(),
            DISTRITO: String(distVal).trim(),
            LAT: parseFloat(rawLat),
            LONG: parseFloat(rawLong)
          };
        }).filter(item => item.ID !== '' && !isNaN(item.LAT) && !isNaN(item.LONG) && item.LAT !== 0);

        globalStructuresData = allStructures;

        structuresMap.clear();
        allStructures.forEach(item => {
          structuresMap.set(item.ID, item);
        });

        populateFilters(allStructures);
        updateDisplay(allStructures);
        
        if (globalLineasGeoJson) {
          renderTunnelsTableAndGeometry();
        }
      },
      error: function(err) {
        console.error("Error al descargar el CSV:", err);
      }
    });

    function renderTunnelsTableAndGeometry() {
      const tbodyTuneles = document.getElementById('tableBodyTuneles');
      if (!tbodyTuneles) return;
      tbodyTuneles.innerHTML = '';
      tunnelsLayer.clearLayers();

      tunnelDefinitions.forEach((t) => {
        const startStruct = structuresMap.get(t.startId);

        const tr = document.createElement('tr');
        const badgeColor = getObraBadgeColor(t.obra);
        
        tr.innerHTML = `
          <td><b>${t.tunnel}</b></td>
          <td>${t.startId}</td>
          <td>${t.labelEnd}</td>
          <td>${t.branch}</td>
          <td><span class="obra-badge" style="background-color: ${badgeColor};">${t.obra}</span></td>
        `;

        if (startStruct && globalLineasGeoJson) {
          const tunnelCoords = extractSubsegmentFromLineas(startStruct, t.endId, t.branch);
          
          if (tunnelCoords && tunnelCoords.length > 0) {
            const tunnelColor = getTunnelColorByObra(t.obra);
            const polyline = L.polyline(tunnelCoords, {
              color: tunnelColor,
              weight: 12,
              opacity: 0.55,
              smoothFactor: 1.2
            });

            polyline.bindPopup(`
              <div class="custom-popup">
                <div class="popup-title">TÚNEL: ${t.tunnel}</div>
                <div class="popup-row"><b>TRAMO:</b> ${t.startId} ➔ ${t.labelEnd}</div>
                <div class="popup-row"><b>RAMAL / LÍNEA:</b> ${t.branch}</div>
                <div class="popup-row"><b>OBRA:</b> ${t.obra}</div>
              </div>
            `);

            tunnelsLayer.addLayer(polyline);

            tr.addEventListener('mouseenter', () => {
              tr.classList.add('selected');
              polyline.setStyle({ opacity: 0.85, weight: 14 });
            });
            tr.addEventListener('mouseleave', () => {
              tr.classList.remove('selected');
              polyline.setStyle({ opacity: 0.55, weight: 12 });
            });
            tr.addEventListener('click', () => {
              map.fitBounds(polyline.getBounds(), { padding: [40, 40], maxZoom: 16 });
              polyline.openPopup();
            });
          }
        }

        tbodyTuneles.appendChild(tr);
      });
    }

    function extractSubsegmentFromLineas(startPt, endPtId, branch) {
      let bestCoords = [];
      if (!globalLineasGeoJson || !globalLineasGeoJson.features) return bestCoords;

      globalLineasGeoJson.features.forEach(feat => {
        const lineaProp = String(feat.properties.LINEA || '').trim();
        if (branch === 'L4' && !lineaProp.includes('4')) return;
        if (branch === 'L2' && !lineaProp.includes('2')) return;

        if (feat.geometry && feat.geometry.coordinates) {
          const coords = feat.geometry.coordinates; // [[lng, lat], ...]
          let startIndex = -1;
          let endIndex = -1;
          let minStartDist = Infinity;
          let minEndDist = Infinity;

          coords.forEach((pt, idx) => {
            const dStart = Math.hypot(pt[1] - startPt.LAT, pt[0] - startPt.LONG);
            if (dStart < minStartDist) {
              minStartDist = dStart;
              startIndex = idx;
            }
          });

          if (endPtId === 'FIN_L2' || endPtId === 'FIN_L4') {
            endIndex = coords.length - 1;
            minEndDist = 0;
          } else {
            const endStruct = structuresMap.get(endPtId);
            if (endStruct) {
              coords.forEach((pt, idx) => {
                const dEnd = Math.hypot(pt[1] - endStruct.LAT, pt[0] - endStruct.LONG);
                if (dEnd < minEndDist) {
                  minEndDist = dEnd;
                  endIndex = idx;
                }
              });
            }
          }

          if (startIndex !== -1 && endIndex !== -1 && minStartDist < 0.05) {
            const from = Math.min(startIndex, endIndex);
            const to = Math.max(startIndex, endIndex);
            bestCoords = coords.slice(from, to + 1).map(c => [c[1], c[0]]);
          }
        }
      });

      return bestCoords;
    }

    function populateFilters(data) {
      const provinces = [...new Set(data.map(item => item.PROVINCIA).filter(Boolean))];
      const districts = [...new Set(data.map(item => item.DISTRITO).filter(Boolean))];
      const obras = [...new Set(data.map(item => item.OBRA).filter(Boolean))].sort();

      const provSelect = document.getElementById('provinceFilter');
      if (provSelect) {
        provSelect.innerHTML = '<option value="">Todas las Provincias</option>';
        provinces.forEach(p => provSelect.innerHTML += `<option value="${p}">${p}</option>`);
      }

      const distSelect = document.getElementById('districtFilter');
      if (distSelect) {
        distSelect.innerHTML = '<option value="">Todos los Distritos</option>';
        districts.forEach(d => distSelect.innerHTML += `<option value="${d}">${d}</option>`);
      }

      const obraSelect = document.getElementById('obraFilter');
      if (obraSelect) {
        obraSelect.innerHTML = '<option value="">Todas las Obras</option>';
        obras.forEach(o => obraSelect.innerHTML += `<option value="${o}">Obra ${o}</option>`);
      }
    }

    function getIconForType(tipo) {
      return L.divIcon({
        className: 'custom-pin',
        html: `<div style="background-color: #2563eb; width: 14px; height: 14px; border: 2.5px solid white; border-radius: 50%; box-shadow: 0 0 6px rgba(0,0,0,0.5);"></div>`,
        iconSize: [14, 14]
      });
    }

    function getObraBadgeColor(obra) {
      if (!obra) return 'transparent';
      const obraColorMap = {
        '801': '#d4e6f1',
        '804': '#fdebd0',
        '803': '#f5b7b1',
        '805': '#a9cce3',
        '806': '#f9e79f',
        '807': '#d4efdf',
        '808': '#a3e4d7',
        '814': '#d7bde2',
        '815': '#f8c471'
      };
      if (obraColorMap[obra]) {
        return obraColorMap[obra];
      }
      const fallbackColors = ['#fadbd8', '#d4efdf', '#d4e6f1', '#fcf3cf', '#e8f8f5', '#ebdef0'];
      let hash = 0;
      for (let i = 0; i < obra.length; i++) {
        hash = obra.charCodeAt(i) + ((hash << 5) - hash);
      }
      return fallbackColors[Math.abs(hash) % fallbackColors.length];
    }

    function updateDisplay(data) {
      markersLayer.clearLayers();
      const tbody = document.getElementById('tableBody');
      if (!tbody) return;
      tbody.innerHTML = '';
      tableRowsMap.clear();

      const latLngs = [];

      data.forEach((item) => {
        const lat = item.LAT;
        const lng = item.LONG;
        latLngs.push([lat, lng]);

        const marker = L.marker([lat, lng], { icon: getIconForType(item.TIPO) });
        
        const popupContent = `
          <div class="custom-popup">
            <div class="popup-title">${item.ID}</div>
            <div class="popup-row"><b>TIPO:</b> ${item.TIPO || 'N/A'}</div>
            <div class="popup-row"><b>NOMBRE LÍNEA:</b> ${item.LINEA || 'N/A'}</div>
            <div class="popup-row"><b>OBRA:</b> ${item.OBRA || 'N/A'}</div>
            <div class="popup-row"><b>PROVINCIA:</b> ${item.PROVINCIA || 'N/A'}</div>
            <div class="popup-row"><b>DISTRITO:</b> ${item.DISTRITO || 'N/A'}</div>
          </div>
        `;
        marker.bindPopup(popupContent);

        marker.bindTooltip(item.ID, {
          permanent: true,
          direction: 'top',
          className: 'id-label',
          offset: [0, -6]
        });

        markersLayer.addLayer(marker);

        const tr = document.createElement('tr');
        
        let distritoFormateado = item.DISTRITO || '';
        if (distritoFormateado.includes(' y ') || distritoFormateado.includes(' - ') || distritoFormateado.length > 20) {
            distritoFormateado = distritoFormateado.replace(/ y | \/ | - /g, '\n');
        }

        const colorBadge = getObraBadgeColor(item.OBRA);

        tr.innerHTML = `
          <td><b>${item.ID}</b></td>
          <td>${item.TIPO || ''}</td>
          <td>${item.LINEA || ''}</td>
          <td><span class="obra-badge" style="background-color: ${colorBadge};">${item.OBRA || ''}</span></td>
          <td>${item.PROVINCIA || ''}</td>
          <td class="district-cell">${distritoFormateado}</td>
        `;

        tr.addEventListener('mouseenter', () => {
          tr.classList.add('selected');
          marker.openPopup();
          map.panTo([lat, lng], { animate: true });
        });
        tr.addEventListener('mouseleave', () => {
          tr.classList.remove('selected');
          marker.closePopup();
        });
        tr.addEventListener('click', () => {
          map.setView([lat, lng], 16);
          marker.openPopup();
        });

        marker.on('click', () => {
          document.querySelectorAll('.data-table tr').forEach(row => row.classList.remove('selected'));
          tr.classList.add('selected');
          tr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });

        marker.on('mouseover', () => {
          tr.classList.add('selected');
        });
        marker.on('mouseout', () => {
          tr.classList.remove('selected');
        });

        tableRowsMap.set(item.ID, tr);
        tbody.appendChild(tr);
      });

      if (latLngs.length > 0) {
        const bounds = L.latLngBounds(latLngs);
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      }
    }

    function applyFilters() {
      const query = document.getElementById('searchFilter').value.toLowerCase();
      const prov = document.getElementById('provinceFilter').value;
      const dist = document.getElementById('districtFilter').value;
      const obra = document.getElementById('obraFilter').value;

      const filtered = allStructures.filter(item => {
        const matchQuery = Object.values(item).some(val => String(val).toLowerCase().includes(query));
        const matchProv = !prov || item.PROVINCIA === prov;
        const matchDist = !dist || item.DISTRITO === dist;
        const matchObra = !obra || item.OBRA === obra;
        return matchQuery && matchProv && matchDist && matchObra;
      });

      updateDisplay(filtered);
    }

    const searchInput = document.getElementById('searchFilter');
    const provSelect = document.getElementById('provinceFilter');
    const distSelect = document.getElementById('districtFilter');
    const obraSelect = document.getElementById('obraFilter');

    if (searchInput) searchInput.addEventListener('input', applyFilters);
    if (provSelect) provSelect.addEventListener('change', applyFilters);
    if (distSelect) distSelect.addEventListener('change', applyFilters);
    if (obraSelect) obraSelect.addEventListener('change', applyFilters);

    const legend = L.control({ position: 'bottomright' });
    legend.onAdd = function (map) {
      const div = L.DomUtil.create('div', 'map-legend');
      div.innerHTML = `
        <div class="legend-header" onclick="window.toggleLegend(this)">
          <span>Leyenda</span>
          <button class="legend-toggle-btn">▲</button>
        </div>
        <div class="legend-body">
          <div class="legend-item"><div class="legend-color" style="background:#2563eb;"></div> Estructura</div>
          <div class="legend-item"><div class="legend-color" style="background:#1A6B11;"></div> Línea 2</div>
          <div class="legend-item"><div class="legend-color" style="background:#1C6873;"></div> Línea 4</div>
          <div class="legend-item"><div class="legend-color" style="background:#10b981; opacity: 0.7;"></div> Túnel TBM (Obra 807)</div>
          <div class="legend-item"><div class="legend-color" style="background:#3b82f6; opacity: 0.7;"></div> Túnel TBM (Obra 801)</div>
          <div class="legend-item"><div class="legend-color" style="background:#f59e0b; opacity: 0.7;"></div> Túnel NATM/PTSA (Obra 804)</div>
        </div>
      `;
      L.DomEvent.disableClickPropagation(div);
      return div;
    };
    legend.addTo(map);

    window.toggleLegend = function(headerEl) {
      const body = headerEl.nextElementSibling;
      const btn = headerEl.querySelector('.legend-toggle-btn');
      if (body.style.display === 'none') {
        body.style.display = 'block';
        btn.textContent = '▲';
      } else {
        body.style.display = 'none';
        btn.textContent = '▼';
      }
    };
}

function inicializarAplicacionMapaSiEsNecesario() {
    if (mapaInicializadoGlobal) return;
    mapaInicializadoGlobal = true;
    inicializarAplicacionMapa();
}
