let violationsData = [];
let accidentsData = [];
let allDbViolations = [];
let violationTypesData = [];
let reportsData = [];

let lastViolationsSignature = '';
let lastHomeViolationsSignature = '';
let lastViolationTypesSignature = '';
let lastAccidentsSignature = '';
let lastHomeAccidentsSignature = '';
let lastReportsSignature = '';

function getFormattedToday() {
  const date = new Date();
  const day = String(date.getDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

function formatCurrency(amount) {
  return '₹' + Number(amount).toLocaleString('en-IN');
}

async function fetchJsonWithRetry(url, options = {}, retries = 1) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, options);
      if (res.ok) {
        return await res.json();
      }
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 150));
      }
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, 150));
    }
  }
  throw new Error(`Request failed: ${url}`);
}

document.addEventListener('DOMContentLoaded', () => {

  const ribbonTabs = document.querySelectorAll('.ribbon-tab');
  const tabViews = document.querySelectorAll('.tab-view');
  const returnHomeBtns = document.querySelectorAll('.btn-return-home');
  const brandLogo = document.getElementById('brandLogo');

  let currentActiveTab = 'home';
  let tabRefreshTimer = null;

  function navigateToTab(tabId, pushHistory = true) {
    const target = (tabId === 'database') ? 'violations' : tabId;
    const targetView = document.getElementById(`view-${target}`) || (target === 'violations' ? document.getElementById('view-database') : null);

    if (!targetView) return;

    if (target === currentActiveTab && targetView.classList.contains('active')) {
      return;
    }

    currentActiveTab = target;

    ribbonTabs.forEach(tab => {
      const t = tab.getAttribute('data-tab');
      const isMatch = (t === target || (target === 'violations' && t === 'database'));
      tab.classList.toggle('active', isMatch);
    });

    tabViews.forEach(view => {
      const isTarget = (view === targetView);
      view.classList.toggle('active', isTarget);
    });

    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }

    if (pushHistory) {
      window.history.pushState({ tab: target }, '', `#${target}`);
    }

    clearTimeout(tabRefreshTimer);
    tabRefreshTimer = setTimeout(() => {
      if (target === 'home') {
        loadHomeViolations();
        loadHomeAccidents();
      } else if (target === 'violations') {
        loadAllViolations(false);
      } else if (target === 'violation-type') {
        loadViolationTypes();
      } else if (target === 'accidents') {
        loadAllAccidents(false);
      } else if (target === 'reports') {
        loadReportsFeed();
      }
    }, 200);
  }

  ribbonTabs.forEach(tab => {
    tab.addEventListener('click', () => navigateToTab(tab.getAttribute('data-tab'), true));
  });

  returnHomeBtns.forEach(btn => {
    btn.addEventListener('click', () => navigateToTab('home', true));
  });

  brandLogo?.addEventListener('click', () => navigateToTab('home', true));

  window.addEventListener('popstate', (e) => {
    const targetTab = e.state?.tab || window.location.hash.replace('#', '') || 'home';
    navigateToTab(targetTab, false);
  });

  const initialHash = window.location.hash.replace('#', '') || 'home';
  if (document.getElementById(`view-${initialHash}`)) {
    navigateToTab(initialHash, false);
  }

  const filterToggleBtn = document.getElementById('filterToggleBtn');
  const filterPopover = document.getElementById('filterPopover');
  const searchInput = document.getElementById('searchInput');

  filterToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    filterPopover?.classList.toggle('show');
  });

  document.addEventListener('click', (e) => {
    if (filterPopover && !filterPopover.contains(e.target) && e.target !== filterToggleBtn) {
      filterPopover.classList.remove('show');
    }
  });

  const searchResultsDropdown = document.getElementById('searchResultsDropdown');
  const searchFilterCriteria = document.getElementById('searchFilterCriteria');
  const sortOrderCriteria = document.getElementById('sortOrderCriteria');
  let cachedDriversDb = [];

  async function fetchCachedDrivers() {
    try {
      const data = await fetchJsonWithRetry('http://127.0.0.1:8000/api/drivers');
      if (Array.isArray(data)) cachedDriversDb = data;
    } catch (e) {
      console.warn('Could not cache drivers:', e);
    }
  }

  function highlightAndScrollToRow(rowElement) {
    if (!rowElement) return;
    rowElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    rowElement.classList.remove('row-highlight-pulse');
    void rowElement.offsetWidth;
    rowElement.classList.add('row-highlight-pulse');
  }

  searchInput?.addEventListener('input', async () => {
    const query = searchInput.value.trim().toUpperCase();
    if (!query) {
      searchResultsDropdown.innerHTML = '';
      searchResultsDropdown.classList.remove('show');
      return;
    }

    const field = searchFilterCriteria?.value || 'vehicle';
    const targetCategory = sortOrderCriteria?.value || 'none';
    let results = [];

    if (targetCategory === 'none') {
      if (cachedDriversDb.length === 0) await fetchCachedDrivers();

      cachedDriversDb.forEach(driver => {
        let matched = false;
        let matchedVal = '';

        if (field === 'vehicle' && driver.Vehicles) {
          const vehMatch = driver.Vehicles.find(v => v.Vehicle_no && v.Vehicle_no.toUpperCase().includes(query));
          if (vehMatch) {
            matched = true;
            matchedVal = vehMatch.Vehicle_no;
          }
        } else if (field === 'license') {
          if (driver.License_no && driver.License_no.toUpperCase().includes(query)) {
            matched = true;
            matchedVal = driver.License_no;
          }
        }

        if (matched) {
          results.push({
            type: 'db',
            title: driver.Driver_name,
            subtitle: `${matchedVal} • ID: ${driver.Driver_id}`,
            dataId: driver.Driver_id,
            badge: 'Drivers DB'
          });
        }
      });
    } else if (targetCategory === 'violations') {
      if (allDbViolations.length === 0) {
        await loadAllViolations(false);
      }

      allDbViolations.forEach(v => {
        let matched = false;
        if (field === 'vehicle' && v.Vehicle_no && v.Vehicle_no.toUpperCase().includes(query)) {
          matched = true;
        } else if (field === 'license' && v.License_no && v.License_no.toUpperCase().includes(query)) {
          matched = true;
        }

        if (matched) {
          results.push({
            type: 'violations',
            title: `${v.Vehicle_no} (${v.Driver_name})`,
            subtitle: `${v.Violation_name} • ${formatCurrency(v.Fine_amount)}`,
            dataId: v.Violation_id,
            badge: 'Violation'
          });
        }
      });
    } else if (targetCategory === 'accidents') {
      if (accidentsData.length === 0) {
        await loadAllAccidents(false);
      }

      accidentsData.forEach(a => {
        let matched = false;
        if (field === 'vehicle' && a.Vehicle_no && a.Vehicle_no.toUpperCase().includes(query)) {
          matched = true;
        } else if (field === 'license' && a.License_no && a.License_no.toUpperCase().includes(query)) {
          matched = true;
        }

        if (matched) {
          results.push({
            type: 'accidents',
            title: `${a.Vehicle_no} • ${a.Accident_type}`,
            subtitle: `${a.Driver_name} • ${a.Location}`,
            dataId: a.Accident_id,
            badge: 'Accident'
          });
        }
      });
    }

    if (results.length === 0) {
      searchResultsDropdown.innerHTML = `<div style="padding: 14px; text-align: center; color: #94a3b8; font-size: 0.85rem;">No matching records found</div>`;
    } else {
      searchResultsDropdown.innerHTML = results.map(r => `
        <div class="search-result-item" data-type="${r.type}" data-id="${r.dataId}">
          <div class="result-main">
            <span class="result-title">${r.title}</span>
            <span class="result-subtitle">${r.subtitle}</span>
          </div>
          <span class="result-badge badge-${r.type === 'db' ? 'db' : r.type === 'violations' ? 'viol' : 'acc'}">${r.badge}</span>
        </div>
      `).join('');

      searchResultsDropdown.querySelectorAll('.search-result-item').forEach(item => {
        item.addEventListener('click', async () => {
          const type = item.getAttribute('data-type');
          const id = item.getAttribute('data-id');

          searchResultsDropdown.classList.remove('show');
          searchInput.value = '';

          if (type === 'db') {
            navigateToTab('settings', true);
            if (!settingsDbCard?.classList.contains('active')) {
              showDatabaseBtn?.click();
            }
            setTimeout(() => {
              const rows = settingsDbBody?.querySelectorAll('tr');
              rows?.forEach(r => {
                if (r.textContent.includes(id)) {
                  highlightAndScrollToRow(r);
                }
              });
            }, 250);
          } else if (type === 'violations') {
            navigateToTab('violations', true);
            setTimeout(() => {
              const rows = allViolationsBody?.querySelectorAll('tr');
              rows?.forEach(r => {
                const badge = r.querySelector('.id-badge');
                if (badge && badge.textContent.trim() === String(id)) {
                  highlightAndScrollToRow(r);
                }
              });
            }, 220);
          } else if (type === 'accidents') {
            navigateToTab('accidents', true);
            setTimeout(() => {
              const rows = allAccidentsBody?.querySelectorAll('tr');
              rows?.forEach(r => {
                const badge = r.querySelector('.id-badge');
                if (badge && badge.textContent.trim() === String(id)) {
                  highlightAndScrollToRow(r);
                }
              });
            }, 220);
          }
        });
      });
    }

    searchResultsDropdown.classList.add('show');
  });

  document.addEventListener('click', (e) => {
    if (!searchInput?.contains(e.target) && !searchResultsDropdown?.contains(e.target)) {
      searchResultsDropdown?.classList.remove('show');
    }
  });

  searchFilterCriteria?.addEventListener('change', () => searchInput?.dispatchEvent(new Event('input')));
  sortOrderCriteria?.addEventListener('change', () => searchInput?.dispatchEvent(new Event('input')));

  const violationModal = document.getElementById('violationModal');
  const accidentModal = document.getElementById('accidentModal');
  const openViolBtn = document.getElementById('openViolationModalBtn');
  const openAccBtn = document.getElementById('openAccidentModalBtn');
  const closeViolBtn = document.getElementById('closeViolationModal');
  const closeAccBtn = document.getElementById('closeAccidentModal');
  const cancelViolBtn = document.getElementById('cancelViolBtn');
  const cancelAccBtn = document.getElementById('cancelAccBtn');

  const violationForm = document.getElementById('violationForm');
  const accidentForm = document.getElementById('accidentForm');
  const violDateInput = document.getElementById('violDate');
  const accDateInput = document.getElementById('accDate');

  const vehicleInput = document.getElementById('violId');
  const licenseInput = document.getElementById('violDriver');
  const autoFetchToggle = document.getElementById('autoFetchToggle');
  const violTypeSelect = document.getElementById('violType');
  const violFineInput = document.getElementById('violFine');

  const accLocationInput = document.getElementById('accLocation');
  const autoLocationToggle = document.getElementById('autoLocationToggle');

  let isAutoFilling = false;

  function showFieldError(inputElem, message) {
    if (!inputElem) return;
    clearFieldError(inputElem);
    inputElem.classList.add('input-warning-border');
    const badge = document.createElement('div');
    badge.className = 'lookup-error-badge';
    badge.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> ${message}`;
    inputElem.parentNode.appendChild(badge);
  }

  function clearFieldError(inputElem) {
    if (!inputElem) return;
    inputElem.classList.remove('input-warning-border');
    const existingBadge = inputElem.parentNode.querySelector('.lookup-error-badge');
    if (existingBadge) existingBadge.remove();
  }

  openViolBtn?.addEventListener('click', () => {
    violationForm?.reset();
    clearFieldError(vehicleInput);
    clearFieldError(licenseInput);
    if (violDateInput) violDateInput.value = getFormattedToday();
    violationModal?.classList.add('active');
  });

  openAccBtn?.addEventListener('click', () => {
    accidentForm?.reset();
    if (accDateInput) accDateInput.value = getFormattedToday();
    if (autoLocationToggle?.checked) {
      autoFetchLocation();
    }
    accidentModal?.classList.add('active');
  });

  const closeHomeModals = () => {
    clearFieldError(vehicleInput);
    clearFieldError(licenseInput);
    violationModal?.classList.remove('active');
    accidentModal?.classList.remove('active');
  };

  closeViolBtn?.addEventListener('click', closeHomeModals);
  cancelViolBtn?.addEventListener('click', closeHomeModals);
  closeAccBtn?.addEventListener('click', closeHomeModals);
  cancelAccBtn?.addEventListener('click', closeHomeModals);

  window.addEventListener('click', (e) => {
    if (e.target === violationModal || e.target === accidentModal) closeHomeModals();
  });

  let vehicleDebounceTimer = null;
  let licenseDebounceTimer = null;

  async function performVehicleLookup() {
    if (isAutoFilling || !autoFetchToggle?.checked) return;
    const plate = vehicleInput.value.trim();
    if (!plate || plate.length < 3) return;

    try {
      const res = await fetch(`http://127.0.0.1:8000/api/lookup/by-vehicle?vehicle_no=${encodeURIComponent(plate)}`);
      if (!res.ok) return;
      const data = await res.json();

      isAutoFilling = true;
      if (data.found && data.licenseNo) {
        licenseInput.value = data.licenseNo;
        clearFieldError(licenseInput);
      } else {
        licenseInput.value = '';
        showFieldError(licenseInput, 'No license found for this vehicle');
      }
      setTimeout(() => { isAutoFilling = false; }, 200);
    } catch (err) {
      console.warn(err);
    }
  }

  async function performLicenseLookup() {
    if (isAutoFilling || !autoFetchToggle?.checked) return;
    const lic = licenseInput.value.trim();
    if (!lic || lic.length < 3) return;

    try {
      const res = await fetch(`http://127.0.0.1:8000/api/lookup/by-license?license_no=${encodeURIComponent(lic)}`);
      if (!res.ok) return;
      const data = await res.json();

      isAutoFilling = true;
      if (data.found && data.vehicleNo) {
        vehicleInput.value = data.vehicleNo;
        clearFieldError(vehicleInput);
      } else {
        vehicleInput.value = '';
        showFieldError(vehicleInput, 'No vehicle found for this license');
      }
      setTimeout(() => { isAutoFilling = false; }, 200);
    } catch (err) {
      console.warn(err);
    }
  }

  vehicleInput?.addEventListener('input', () => {
    clearFieldError(vehicleInput);
    clearTimeout(vehicleDebounceTimer);
    if (vehicleInput.value.trim().length >= 4) {
      vehicleDebounceTimer = setTimeout(performVehicleLookup, 400);
    }
  });
  vehicleInput?.addEventListener('change', performVehicleLookup);

  licenseInput?.addEventListener('input', () => {
    clearFieldError(licenseInput);
    clearTimeout(licenseDebounceTimer);
    if (licenseInput.value.trim().length >= 4) {
      licenseDebounceTimer = setTimeout(performLicenseLookup, 400);
    }
  });
  licenseInput?.addEventListener('change', performLicenseLookup);

  const triggerCameraBtn = document.getElementById('triggerCameraBtn');
  const platePhotoInput = document.getElementById('platePhotoInput');

  triggerCameraBtn?.addEventListener('click', () => platePhotoInput?.click());

  platePhotoInput?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    triggerCameraBtn.classList.add('loading');
    triggerCameraBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('http://127.0.0.1:8000/api/extract-plate', {
        method: 'POST',
        body: formData
      });
      if (!res.ok) throw new Error('Plate recognition failed');
      const data = await res.json();

      if (data.plate_number) {
        vehicleInput.value = data.plate_number;
        clearFieldError(vehicleInput);
        performVehicleLookup();
      } else {
        alert('Could not recognize plate. Enter manually.');
      }
    } catch (err) {
      alert('Camera Error: ' + err.message);
    } finally {
      triggerCameraBtn.classList.remove('loading');
      triggerCameraBtn.innerHTML = `<i class="fa-solid fa-camera"></i>`;
      platePhotoInput.value = '';
    }
  });

  const vioTypesTableBody = document.getElementById('violationTypesBody');
  const vioTypesCountSpan = document.getElementById('violationTypesCount');
  let violationTypesInFlight = null;

  function renderViolationTypes(data) {
    if (vioTypesCountSpan) vioTypesCountSpan.textContent = data.length;

    const sig = JSON.stringify(data);
    if (sig === lastViolationTypesSignature) return;
    lastViolationTypesSignature = sig;

    if (vioTypesTableBody) {
      if (data.length === 0) {
        vioTypesTableBody.innerHTML = `<tr class="empty-row"><td colspan="5">No violation rules found in database.</td></tr>`;
      } else {
        vioTypesTableBody.innerHTML = data.map(v => `
          <tr>
            <td><strong class="id-badge">${v.Violation_type_id}</strong></td>
            <td><strong>${v.Violation_name}</strong></td>
            <td style="color: #64748b;">${v.Description || 'N/A'}</td>
            <td class="fine-amount">${formatCurrency(v.Fine_amount)}</td>
            <td><span class="points-badge">${v.Penalty_points} pts</span></td>
          </tr>
        `).join('');
      }
    }

    if (violTypeSelect) {
      const currentVal = violTypeSelect.value;
      violTypeSelect.innerHTML = `<option value="" disabled selected>Select violation type</option>`;
      data.forEach(v => {
        const opt = document.createElement('option');
        opt.value = v.Violation_type_id;
        opt.textContent = `${v.Violation_name} (${v.Penalty_points} pts deduction)`;
        opt.dataset.fine = v.Fine_amount;
        violTypeSelect.appendChild(opt);
      });
      if (currentVal) violTypeSelect.value = currentVal;
    }
  }

  async function loadViolationTypes() {
    if (violationTypesInFlight) return violationTypesInFlight;

    violationTypesInFlight = (async () => {
      try {
        const data = await fetchJsonWithRetry('http://127.0.0.1:8000/api/violation-types');
        if (Array.isArray(data)) {
          violationTypesData = data;
          renderViolationTypes(violationTypesData);
        }
      } catch (err) {
        console.warn('Error loading violation types:', err);
        if (violationTypesData.length === 0 && vioTypesTableBody) {
          vioTypesTableBody.innerHTML = `<tr class="empty-row"><td colspan="5">No violation rules found in database.</td></tr>`;
        }
      } finally {
        violationTypesInFlight = null;
      }
    })();

    return violationTypesInFlight;
  }

  violTypeSelect?.addEventListener('change', () => {
    const selected = violTypeSelect.options[violTypeSelect.selectedIndex];
    if (selected?.dataset?.fine && violFineInput) {
      violFineInput.value = selected.dataset.fine;
    }
  });

  const addVioTypeModal = document.getElementById('addVioTypeModal');
  const openAddVioTypeModalBtn = document.getElementById('openAddVioTypeModalBtn');
  const closeAddVioTypeModalBtn = document.getElementById('closeAddVioTypeModal');
  const cancelAddVioTypeBtn = document.getElementById('cancelAddVioTypeBtn');
  const addVioTypeForm = document.getElementById('addVioTypeForm');

  const closeAddTypeModal = () => addVioTypeModal?.classList.remove('active');
  openAddVioTypeModalBtn?.addEventListener('click', () => {
    addVioTypeForm?.reset();
    addVioTypeModal?.classList.add('active');
  });
  closeAddVioTypeModalBtn?.addEventListener('click', closeAddTypeModal);
  cancelAddVioTypeBtn?.addEventListener('click', closeAddTypeModal);

  addVioTypeForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('newVioName').value.trim(),
      description: document.getElementById('newVioDesc').value.trim(),
      fineAmount: parseFloat(document.getElementById('newVioFine').value) || 0,
      penaltyPoints: parseInt(document.getElementById('newVioPoints').value, 10) || 0
    };

    try {
      const res = await fetch('http://127.0.0.1:8000/api/violation-types', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Save failed');
      closeAddTypeModal();
      lastViolationTypesSignature = '';
      await loadViolationTypes();
      alert(`Rule "${payload.name}" saved!`);
    } catch (err) {
      alert(err.message);
    }
  });

  const viewAllViolationsBtn = document.getElementById('viewAllViolationsBtn');
  const openViolFromListBtn = document.getElementById('openViolFromListBtn');
  const allViolationsBody = document.getElementById('allViolationsBody');
  const allViolationsCount = document.getElementById('allViolationsCount');
  let violationsInFlight = null;

  viewAllViolationsBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    navigateToTab('violations', true);
  });

  openViolFromListBtn?.addEventListener('click', () => openViolBtn?.click());

  function renderHomeViolationsTable(data) {
    const tbody = document.getElementById('violationsBody');
    const count = document.getElementById('violationsCount');
    if (count) count.textContent = data.length;
    if (!tbody) return;

    const sig = JSON.stringify(data);
    if (sig === lastHomeViolationsSignature) return;
    lastHomeViolationsSignature = sig;

    if (data.length === 0) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="6">No violations found in database.</td></tr>`;
      return;
    }

    tbody.innerHTML = data.map(v => `
      <tr>
        <td class="id-badge">${v.Violation_id}</td>
        <td><strong>${v.Vehicle_no}</strong></td>
        <td><strong>${v.Driver_name}</strong><br><small style="color:#64748b;">${v.License_no}</small></td>
        <td>${v.Violation_name || 'Traffic Infraction'}</td>
        <td class="fine-amount">${formatCurrency(v.Fine_amount)}</td>
        <td>${v.Violation_date}</td>
      </tr>
    `).join('');
  }

  function renderAllViolationsTable(data) {
    if (allViolationsCount) allViolationsCount.textContent = data.length;
    if (!allViolationsBody) return;

    const sig = JSON.stringify(data);
    if (sig === lastViolationsSignature) return;
    lastViolationsSignature = sig;

    if (data.length === 0) {
      allViolationsBody.innerHTML = `<tr class="empty-row"><td colspan="9">No violations recorded yet.</td></tr>`;
      return;
    }

    allViolationsBody.innerHTML = data.map(v => {
      const status = v.Status || 'Pending';
      return `
        <tr>
          <td class="id-badge">${v.Violation_id}</td>
          <td><strong>${v.Vehicle_no}</strong></td>
          <td><strong>${v.Driver_name}</strong></td>
          <td>${v.License_no}</td>
          <td>${v.Violation_name || 'Traffic Infraction'}</td>
          <td class="fine-amount">${formatCurrency(v.Fine_amount)}</td>
          <td>${v.Violation_date}</td>
          <td><span class="status-badge ${status.toLowerCase()}">${status}</span></td>
          <td style="text-align: center;">
            <button class="btn-details" data-driver-id="${v.Driver_id}">
              <i class="fa-solid fa-user"></i> Details
            </button>
          </td>
        </tr>
      `;
    }).join('');

    allViolationsBody.querySelectorAll('.btn-details').forEach(btn => {
      btn.addEventListener('click', () => {
        openDriverDetailsPopup(btn.getAttribute('data-driver-id'));
      });
    });
  }

  async function loadHomeViolations() {
    try {
      const data = await fetchJsonWithRetry('http://127.0.0.1:8000/api/violations?limit=10');
      if (Array.isArray(data)) {
        violationsData = data;
        renderHomeViolationsTable(data);
        if (allDbViolations.length === 0 && data.length > 0) {
          allDbViolations = data;
          renderAllViolationsTable(data);
        }
      }
    } catch (err) {
      console.warn(err);
      if (violationsData.length === 0) {
        const tbody = document.getElementById('violationsBody');
        if (tbody && !lastHomeViolationsSignature) {
          tbody.innerHTML = `<tr class="empty-row"><td colspan="6">No violations found in database.</td></tr>`;
        }
      }
    }
  }

  async function loadAllViolations(showLoading = true) {
    if (!allViolationsBody) return;

    if (showLoading && allDbViolations.length === 0 && !lastViolationsSignature) {
      allViolationsBody.innerHTML = `<tr class="empty-row"><td colspan="9">Loading registered violations...</td></tr>`;
    }

    if (violationsInFlight) return violationsInFlight;

    violationsInFlight = (async () => {
      try {
        const data = await fetchJsonWithRetry('http://127.0.0.1:8000/api/violations');
        if (Array.isArray(data)) {
          allDbViolations = data;
          renderAllViolationsTable(allDbViolations);
          renderHomeViolationsTable(allDbViolations.slice(0, 10));
        }
      } catch (err) {
        console.warn(err);
        if (allDbViolations.length === 0 && !lastViolationsSignature) {
          allViolationsBody.innerHTML = `<tr class="empty-row"><td colspan="9">No violations recorded yet.</td></tr>`;
        }
        const homeTbody = document.getElementById('violationsBody');
        if (homeTbody && !lastHomeViolationsSignature) {
          homeTbody.innerHTML = `<tr class="empty-row"><td colspan="6">No violations found in database.</td></tr>`;
        }
      } finally {
        violationsInFlight = null;
      }
    })();

    return violationsInFlight;
  }

  violationForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const plateVal = vehicleInput.value.trim();
    const licenseVal = licenseInput.value.trim();
    const chosenTypeId = parseInt(violTypeSelect.value, 10);

    if (!plateVal && !licenseVal) {
      showFieldError(vehicleInput, 'Enter Vehicle No. or License No.');
      showFieldError(licenseInput, 'Enter Vehicle No. or License No.');
      return;
    }

    if (!chosenTypeId) {
      alert('Please select a violation type.');
      return;
    }

    const payload = {
      vehicleNo: plateVal || 'UNREGISTERED',
      licenseNo: licenseVal || null,
      violationTypeId: chosenTypeId,
      fineAmount: parseFloat(violFineInput.value) || 0,
      date: violDateInput.value
    };

    try {
      const res = await fetch('http://127.0.0.1:8000/api/violations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) throw new Error('Database insert failed');

      closeHomeModals();
      lastViolationsSignature = '';
      lastHomeViolationsSignature = '';
      await loadAllViolations(false);
      await loadHomeViolations();
      alert('Violation logged successfully!');
    } catch (err) {
      alert('Error saving violation: ' + err.message);
    }
  });

  const driverInfoModal = document.getElementById('driverInfoModal');
  const closeDriverInfoModal = document.getElementById('closeDriverInfoModal');
  const closeDriverInfoBtn = document.getElementById('closeDriverInfoBtn');
  const driverInfoContent = document.getElementById('driverInfoContent');

  const closeDriverProfile = () => driverInfoModal?.classList.remove('active');
  closeDriverInfoModal?.addEventListener('click', closeDriverProfile);
  closeDriverInfoBtn?.addEventListener('click', closeDriverProfile);
  window.addEventListener('click', (e) => {
    if (e.target === driverInfoModal) closeDriverProfile();
  });

  async function openDriverDetailsPopup(driverId) {
    if (!driverInfoContent) return;
    driverInfoContent.innerHTML = `<p style="text-align:center; padding: 20px;">Fetching driver profile...</p>`;
    driverInfoModal?.classList.add('active');

    try {
      const data = await fetchJsonWithRetry(`http://127.0.0.1:8000/api/drivers/${driverId}/details`);
      const d = data.driver;
      const vList = data.vehicles;
      const stats = data.stats;

      const currentPoints = Number(stats.remaining_points);

      let scoreClass = 'score-green';
      let scoreTag = 'Good Standing';

      if (currentPoints > 80) {
        scoreClass = 'score-green';
        scoreTag = 'Good Standing';
      } else if (currentPoints > 60) {
        scoreClass = 'score-orange';
        scoreTag = 'Warning';
      } else {
        scoreClass = 'score-red';
        scoreTag = 'Suspension Risk';
      }

      let genderDisplay = d.Gender || 'N/A';
      const gLower = genderDisplay.toLowerCase();
      if (gLower === 'f' || gLower === 'female') {
        genderDisplay = 'Female (F)';
      } else if (gLower === 'm' || gLower === 'male') {
        genderDisplay = 'Male (M)';
      }

      const vehiclesPills = vList.length > 0
        ? vList.map(v => `<span class="veh-pill"><i class="fa-solid fa-car"></i> <strong>${v.Vehicle_no}</strong> (${v.Brand} ${v.Model})</span>`).join(' ')
        : '<em>No vehicles listed</em>';

      driverInfoContent.innerHTML = `
        <div class="stats-card-row">
          <div class="stats-mini-card">
            <h4>${stats.total_violations}</h4>
            <p>Total Violations</p>
          </div>
          
          <div class="stats-mini-card ${scoreClass}">
            <h4>${currentPoints} / 100</h4>
            <p>Score • ${scoreTag}</p>
          </div>

          <div class="stats-mini-card">
            <h4>${formatCurrency(stats.total_fines)}</h4>
            <p>Total Fine Owed</p>
          </div>
        </div>

        <div class="driver-details-grid">
          <div class="detail-item">
            <label>Driver ID</label>
            <span>${d.Driver_id}</span>
          </div>
          <div class="detail-item">
            <label>Full Name</label>
            <span>${d.Driver_name}</span>
          </div>
          <div class="detail-item">
            <label>Gender</label>
            <span>${genderDisplay}</span>
          </div>
          <div class="detail-item">
            <label>Date of Birth</label>
            <span>${d.Date_of_birth || 'N/A'}</span>
          </div>
          <div class="detail-item">
            <label>License No</label>
            <span>${d.License_no || 'N/A'}</span>
          </div>
          <div class="detail-item">
            <label>Phone Number</label>
            <span>${d.Phone || 'N/A'}</span>
          </div>
          <div class="detail-item" style="grid-column: span 2;">
            <label>Address</label>
            <span>${d.Address || 'N/A'}</span>
          </div>
        </div>

        <div style="margin-top: 10px;">
          <label style="font-size:0.75rem; color:#64748b; font-weight:700; text-transform:uppercase;">Registered Vehicles</label>
          <div style="margin-top: 6px; display: flex; flex-wrap: wrap; gap: 6px;">
            ${vehiclesPills}
          </div>
        </div>
      `;
    } catch (err) {
      driverInfoContent.innerHTML = `<p style="color:#ef4444; text-align:center;">Failed to load driver profile.</p>`;
    }
  }

  const viewAllAccidentsBtn = document.getElementById('viewAllAccidentsBtn');
  const openAccFromListBtn = document.getElementById('openAccFromListBtn');
  const allAccidentsBody = document.getElementById('allAccidentsBody');
  const allAccidentsCount = document.getElementById('allAccidentsCount');
  const accidentsBody = document.getElementById('accidentsBody');
  const accidentsCount = document.getElementById('accidentsCount');
  let accidentsInFlight = null;

  viewAllAccidentsBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    navigateToTab('accidents', true);
  });

  openAccFromListBtn?.addEventListener('click', () => {
    openAccBtn?.click();
  });

  function autoFetchLocation() {
    if (!autoLocationToggle?.checked || !accLocationInput) return;

    accLocationInput.placeholder = 'Detecting current location...';

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          try {
            const response = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`
            );
            if (response.ok) {
              const data = await response.json();
              const road = data.address?.road || data.address?.suburb || 'Intersection';
              const city = data.address?.city || data.address?.town || data.address?.state || 'Main Junction';
              accLocationInput.value = `${road}, ${city}`;
              return;
            }
          } catch (err) {
            console.warn('Reverse geocoding error:', err);
          }
          accLocationInput.value = `GPS: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
        },
        (error) => {
          console.warn('Geolocation unavailable:', error.message);
          accLocationInput.value = 'Park Circus Crossing, Kolkata';
        },
        { timeout: 5000 }
      );
    } else {
      accLocationInput.value = 'Park Circus Crossing, Kolkata';
    }
  }

  autoLocationToggle?.addEventListener('change', () => {
    if (autoLocationToggle.checked) {
      autoFetchLocation();
    } else {
      if (accLocationInput) accLocationInput.placeholder = 'Type location manually...';
    }
  });

  function renderHomeAccidentsTable(data) {
    if (accidentsCount) accidentsCount.textContent = data.length;
    if (!accidentsBody) return;

    const sig = JSON.stringify(data);
    if (sig === lastHomeAccidentsSignature) return;
    lastHomeAccidentsSignature = sig;

    if (data.length === 0) {
      accidentsBody.innerHTML = `<tr class="empty-row"><td colspan="6">No accidents found in database.</td></tr>`;
      return;
    }

    accidentsBody.innerHTML = data.map(a => `
      <tr>
        <td class="id-badge">${a.Accident_id}</td>
        <td><strong>${a.Vehicle_no}</strong></td>
        <td>${a.Accident_type}</td>
        <td><span class="severity-badge ${a.Severity.toLowerCase()}">${a.Severity}</span></td>
        <td>${a.Location}</td>
        <td>${a.Accident_date}</td>
      </tr>
    `).join('');
  }

  function renderAllAccidentsTable(data) {
    if (allAccidentsCount) allAccidentsCount.textContent = data.length;
    if (!allAccidentsBody) return;

    const sig = JSON.stringify(data);
    if (sig === lastAccidentsSignature) return;
    lastAccidentsSignature = sig;

    if (data.length === 0) {
      allAccidentsBody.innerHTML = `<tr class="empty-row"><td colspan="7">No accident records stored in database.</td></tr>`;
      return;
    }

    allAccidentsBody.innerHTML = data.map(a => `
      <tr>
        <td class="id-badge">${a.Accident_id}</td>
        <td><strong>${a.Vehicle_no}</strong></td>
        <td>${a.Accident_type}</td>
        <td><span class="severity-badge ${a.Severity.toLowerCase()}">${a.Severity}</span></td>
        <td>${a.Location}</td>
        <td>${a.Accident_date}</td>
        <td style="text-align: center;">
          <button class="btn-details btn-acc-details" data-acc-id="${a.Accident_id}">
            <i class="fa-solid fa-circle-info"></i> Details
          </button>
        </td>
      </tr>
    `).join('');

    allAccidentsBody.querySelectorAll('.btn-acc-details').forEach(btn => {
      btn.addEventListener('click', () => {
        const accId = parseInt(btn.getAttribute('data-acc-id'), 10);
        const record = accidentsData.find(item => item.Accident_id === accId);
        if (record) openAccidentDetailsPopup(record);
      });
    });
  }

  async function loadHomeAccidents() {
    try {
      const data = await fetchJsonWithRetry('http://127.0.0.1:8000/api/accidents?limit=10');
      if (Array.isArray(data)) {
        renderHomeAccidentsTable(data);
        if (accidentsData.length === 0 && data.length > 0) {
          accidentsData = data;
          renderAllAccidentsTable(data);
        }
      }
    } catch (err) {
      console.warn('Error loading recent accidents:', err);
      if (accidentsBody && !lastHomeAccidentsSignature) {
        accidentsBody.innerHTML = `<tr class="empty-row"><td colspan="6">No accidents found in database.</td></tr>`;
      }
    }
  }

  const accidentDetailsModal = document.getElementById('accidentDetailsModal');
  const closeAccidentDetailsModal = document.getElementById('closeAccidentDetailsModal');
  const closeAccidentDetailsBtn = document.getElementById('closeAccidentDetailsBtn');
  const accidentDetailsContent = document.getElementById('accidentDetailsContent');

  const closeAccDetailsFn = () => accidentDetailsModal?.classList.remove('active');
  closeAccidentDetailsModal?.addEventListener('click', closeAccDetailsFn);
  closeAccidentDetailsBtn?.addEventListener('click', closeAccDetailsFn);
  window.addEventListener('click', (e) => {
    if (e.target === accidentDetailsModal) closeAccDetailsFn();
  });

  async function loadAllAccidents(showLoading = true) {
    if (!allAccidentsBody) return;

    if (showLoading && accidentsData.length === 0 && !lastAccidentsSignature) {
      allAccidentsBody.innerHTML = `<tr class="empty-row"><td colspan="7">Loading registered accidents...</td></tr>`;
    }

    if (accidentsInFlight) return accidentsInFlight;

    accidentsInFlight = (async () => {
      try {
        const data = await fetchJsonWithRetry('http://127.0.0.1:8000/api/accidents');
        if (Array.isArray(data)) {
          accidentsData = data;
          renderAllAccidentsTable(accidentsData);
          renderHomeAccidentsTable(accidentsData.slice(0, 10));
        }
      } catch (err) {
        console.warn('Error loading accidents:', err);
        if (accidentsData.length === 0 && !lastAccidentsSignature) {
          allAccidentsBody.innerHTML = `<tr class="empty-row"><td colspan="7">No accident records stored in database.</td></tr>`;
        }
        if (accidentsBody && !lastHomeAccidentsSignature) {
          accidentsBody.innerHTML = `<tr class="empty-row"><td colspan="6">No accidents found in database.</td></tr>`;
        }
      } finally {
        accidentsInFlight = null;
      }
    })();

    return accidentsInFlight;
  }

  function openAccidentDetailsPopup(a) {
    if (!accidentDetailsContent) return;

    accidentDetailsContent.innerHTML = `
      <div class="stats-card-row">
        <div class="stats-mini-card">
          <h4>${a.Vehicles_involved || 1}</h4>
          <p>Vehicles Involved</p>
        </div>
        <div class="stats-mini-card score-orange">
          <h4>${a.Injuries || 0}</h4>
          <p>Injuries Reported</p>
        </div>
        <div class="stats-mini-card ${a.Deaths > 0 ? 'score-red' : ''}">
          <h4>${a.Deaths || 0}</h4>
          <p>Fatalities</p>
        </div>
      </div>

      <div class="driver-details-grid">
        <div class="detail-item">
          <label>Driver ID</label>
          <span>${a.Driver_id}</span>
        </div>
        <div class="detail-item">
          <label>Driver Name</label>
          <span><strong>${a.Driver_name}</strong></span>
        </div>
        <div class="detail-item">
          <label>Vehicle No.</label>
          <span>${a.Vehicle_no}</span>
        </div>
        <div class="detail-item">
          <label>License No.</label>
          <span>${a.License_no || 'N/A'}</span>
        </div>
        <div class="detail-item">
          <label>Phone</label>
          <span>${a.Phone || 'N/A'}</span>
        </div>
        <div class="detail-item">
          <label>Severity & Type</label>
          <span>${a.Severity} • ${a.Accident_type}</span>
        </div>
        <div class="detail-item" style="grid-column: span 2;">
          <label>Accident Location</label>
          <span>${a.Location}</span>
        </div>
        <div class="detail-item" style="grid-column: span 2;">
          <label>Accident Date & Time</label>
          <span>${a.Accident_date}</span>
        </div>
        <div class="detail-item" style="grid-column: span 2;">
          <label>Incident Description</label>
          <span>${a.Description || 'No description logged.'}</span>
        </div>
      </div>
    `;

    accidentDetailsModal?.classList.add('active');
  }

  accidentForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const vehVal = document.getElementById('accVehNo')?.value.trim();
    const locVal = accLocationInput?.value.trim();

    if (!vehVal) {
      alert('Vehicle Number is mandatory.');
      return;
    }
    if (!locVal) {
      alert('Location is mandatory.');
      return;
    }

    const payload = {
      vehicleNo: vehVal,
      licenseNo: document.getElementById('accLicenseNo')?.value.trim() || null,
      location: locVal,
      accidentType: document.getElementById('accType')?.value || 'Collision',
      severity: document.getElementById('accSeverity')?.value || 'Moderate',
      vehiclesInvolved: parseInt(document.getElementById('accVehInvolved')?.value, 10) || 1,
      injuries: parseInt(document.getElementById('accInjuries')?.value, 10) || 0,
      deaths: parseInt(document.getElementById('accDeaths')?.value, 10) || 0,
      description: document.getElementById('accDescription')?.value.trim() || ''
    };

    try {
      const res = await fetch('http://127.0.0.1:8000/api/accidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) throw new Error('Database insert failed');

      closeHomeModals();
      lastAccidentsSignature = '';
      lastHomeAccidentsSignature = '';
      await loadAllAccidents(false);
      await loadHomeAccidents();
      alert('Accident recorded successfully in MySQL!');
    } catch (err) {
      alert('Error saving accident: ' + err.message);
    }
  });

  const driverDetailsModal = document.getElementById('driverDetailsModal');
  const openDriverModalBtn = document.getElementById('openDriverModalBtn');
  const closeDriverModal = document.getElementById('closeDriverModal');
  const cancelDriverModalBtn = document.getElementById('cancelDriverModalBtn');
  const driverDetailsForm = document.getElementById('driverDetailsForm');
  const addNewVehicleBlockBtn = document.getElementById('addNewVehicleBlockBtn');
  const dynamicVehiclesWrapper = document.getElementById('dynamicVehiclesWrapper');

  openDriverModalBtn?.addEventListener('click', () => {
    driverDetailsForm?.reset();
    resetVehicleDetailBlocks();
    driverDetailsModal?.classList.add('active');
  });

  const closeDriverModalFn = () => driverDetailsModal?.classList.remove('active');
  closeDriverModal?.addEventListener('click', closeDriverModalFn);
  cancelDriverModalBtn?.addEventListener('click', closeDriverModalFn);

  window.addEventListener('click', (e) => {
    if (e.target === driverDetailsModal) closeDriverModalFn();
  });

  function resetVehicleDetailBlocks() {
    if (!dynamicVehiclesWrapper) return;
    dynamicVehiclesWrapper.innerHTML = `
      <div class="vehicle-detail-block">
        <div class="vehicle-block-header">
          <span class="veh-count-tag">Vehicle #1</span>
          <button type="button" class="btn-remove-veh-block" style="visibility: hidden;">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>
        
        <div class="form-row-3">
          <div class="form-group">
            <label>Vehicle No.</label>
            <input type="text" class="det-veh-no" placeholder="e.g. WB-01-AB-1234" required />
          </div>
          <div class="form-group">
            <label>Vehicle Type</label>
            <select class="det-veh-type" required>
              <option value="" disabled selected>Select Type</option>
              <option value="Car / Sedan">Car / Sedan</option>
              <option value="SUV">SUV</option>
              <option value="Two-Wheeler / Bike">Two-Wheeler / Bike</option>
              <option value="Commercial Truck">Commercial Truck</option>
              <option value="Bus">Bus</option>
            </select>
          </div>
          <div class="form-group">
            <label>Brand</label>
            <input type="text" class="det-veh-brand" placeholder="e.g. Hyundai, Honda, Tata" required />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>Model</label>
            <input type="text" class="det-veh-model" placeholder="e.g. Creta SX / Swift" required />
          </div>
          <div class="form-group">
            <label>Colour</label>
            <input type="text" class="det-veh-colour" placeholder="e.g. Polar White, Metallic Grey" required />
          </div>
        </div>
      </div>
    `;
  }

  addNewVehicleBlockBtn?.addEventListener('click', () => {
    if (!dynamicVehiclesWrapper) return;
    const existingCount = dynamicVehiclesWrapper.querySelectorAll('.vehicle-detail-block').length + 1;
    const block = document.createElement('div');
    block.className = 'vehicle-detail-block';
    block.innerHTML = `
      <div class="vehicle-block-header">
        <span class="veh-count-tag">Vehicle #${existingCount}</span>
        <button type="button" class="btn-remove-veh-block" title="Remove this vehicle">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      </div>
      
      <div class="form-row-3">
        <div class="form-group">
          <label>Vehicle No.</label>
          <input type="text" class="det-veh-no" placeholder="e.g. WB-02-CD-5678" required />
        </div>
        <div class="form-group">
          <label>Vehicle Type</label>
          <select class="det-veh-type" required>
            <option value="" disabled selected>Select Type</option>
            <option value="Car / Sedan">Car / Sedan</option>
            <option value="SUV">SUV</option>
            <option value="Two-Wheeler / Bike">Two-Wheeler / Bike</option>
            <option value="Commercial Truck">Commercial Truck</option>
            <option value="Bus">Bus</option>
          </select>
        </div>
        <div class="form-group">
          <label>Brand</label>
          <input type="text" class="det-veh-brand" placeholder="e.g. Hyundai, Honda, Tata" required />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label>Model</label>
          <input type="text" class="det-veh-model" placeholder="e.g. City / Scorpio" required />
        </div>
        <div class="form-group">
          <label>Colour</label>
          <input type="text" class="det-veh-colour" placeholder="e.g. Jet Black, Cherry Red" required />
        </div>
      </div>
    `;

    block.querySelector('.btn-remove-veh-block')?.addEventListener('click', () => block.remove());
    dynamicVehiclesWrapper.appendChild(block);
  });

  driverDetailsForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const vehicleBlocks = dynamicVehiclesWrapper.querySelectorAll('.vehicle-detail-block');
    const vehiclesList = [];

    vehicleBlocks.forEach(blk => {
      vehiclesList.push({
        vehicleNo: blk.querySelector('.det-veh-no').value.trim(),
        vehicleType: blk.querySelector('.det-veh-type').value,
        brand: blk.querySelector('.det-veh-brand').value.trim(),
        model: blk.querySelector('.det-veh-model').value.trim(),
        colour: blk.querySelector('.det-veh-colour').value.trim()
      });
    });

    const payload = {
      driverId: document.getElementById('driverId').value.trim(),
      name: document.getElementById('driverName').value.trim(),
      dob: document.getElementById('driverDob').value || null,
      gender: document.getElementById('driverGender').value,
      phone: document.getElementById('driverPhone').value.trim(),
      address: document.getElementById('driverAddress').value.trim(),
      licenseNo: document.getElementById('driverLicenseNo').value.trim(),
      licenseExpiry: document.getElementById('driverLicenseExpiry').value || null,
      vehicles: vehiclesList
    };

    try {
      const res = await fetch('http://127.0.0.1:8000/api/drivers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) throw new Error('Database server returned an error');
      alert(`Driver "${payload.name}" and ${vehiclesList.length} vehicle(s) saved to MySQL!`);
      closeDriverModalFn();
      await fetchCachedDrivers();

      if (settingsDbCard?.classList.contains('active')) {
        showDatabaseBtn?.click();
      }
    } catch (err) {
      alert('Could not save to MySQL: ' + err.message);
    }
  });

  const showDatabaseBtn = document.getElementById('showDatabaseBtn');
  const settingsDbCard = document.getElementById('settingsDbCard');
  const closeSettingsDbBtn = document.getElementById('closeSettingsDbBtn');
  const settingsDbBody = document.getElementById('settingsDbBody');
  const settingsDbCount = document.getElementById('settingsDbCount');

  showDatabaseBtn?.addEventListener('click', async () => {
    if (!settingsDbCard || !settingsDbBody) return;
    settingsDbCard.classList.add('active');
    settingsDbBody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 26px;">Connecting to MySQL database...</td></tr>`;

    try {
      const data = await fetchJsonWithRetry('http://127.0.0.1:8000/api/drivers');
      cachedDriversDb = Array.isArray(data) ? data : [];
      renderMySQLRecords(cachedDriversDb);
    } catch (err) {
      settingsDbBody.innerHTML = `<tr><td colspan="5" style="text-align:center; color: #dc2626; padding: 24px;">Failed to connect to FastAPI.</td></tr>`;
    }

    settingsDbCard.scrollIntoView({ behavior: 'smooth' });
  });

  closeSettingsDbBtn?.addEventListener('click', () => settingsDbCard?.classList.remove('active'));

  function renderMySQLRecords(records) {
    if (settingsDbCount) settingsDbCount.textContent = records.length;
    if (!settingsDbBody) return;

    if (!records || records.length === 0) {
      settingsDbBody.innerHTML = `<tr class="empty-row"><td colspan="5">No records found in MySQL database.</td></tr>`;
      return;
    }

    settingsDbBody.innerHTML = records.map(r => {
      const vehiclesHtml = (r.Vehicles && r.Vehicles.length > 0)
        ? `<div class="veh-badge-list">${r.Vehicles.map(v => 
            `<span class="veh-pill"><i class="fa-solid fa-car"></i> <strong>${v.Vehicle_no}</strong> (${v.Vehicle_type} -${v.Brand} ${v.Model},${v.Colour})</span>`
          ).join('')}</div>`
        : '<span style="color:#948ea8; font-style:italic;">No vehicles registered</span>';

      return `
        <tr>
          <td><strong class="id-badge">${r.Driver_id}</strong></td>
          <td><strong>${r.Driver_name}</strong><br><small style="color:#726b8e;">${r.Gender} • DOB: ${r.Date_of_birth}</small></td>
          <td><strong>${r.License_no}</strong><br><small style="color:#726b8e;">Expires: ${r.license_expiry}</small></td>
          <td>${r.Phone}<br><small style="color:#726b8e;">${r.Address}</small></td>
          <td>${vehiclesHtml}</td>
        </tr>
      `;
    }).join('');
  }

  const reportModal = document.getElementById('reportModal');
  const openReportModalBtn = document.getElementById('openReportModalBtn');
  const closeReportModalBtn = document.getElementById('closeReportModal');
  const cancelReportBtn = document.getElementById('cancelReportBtn');
  const reportForm = document.getElementById('reportForm');
  const reportsFeedContainer = document.getElementById('reportsFeedContainer');
  const reportsCount = document.getElementById('reportsCount');

  const reportPhotoDropzone = document.getElementById('reportPhotoDropzone');
  const reportPhotoFile = document.getElementById('reportPhotoFile');
  const reportPhotoPrompt = document.getElementById('reportPhotoPrompt');
  const reportPhotoPreviewContainer = document.getElementById('reportPhotoPreviewContainer');
  const reportPhotoPreviewImg = document.getElementById('reportPhotoPreviewImg');
  const btnRemovePreview = document.getElementById('btnRemovePreview');

  let currentSelectedPhotoBase64 = null;

  function getStoredReportPhoto(reportId) {
    try {
      return localStorage.getItem(`report_photo_${reportId}`);
    } catch (err) {
      console.warn('Could not read report photo from browser storage:', err);
      return null;
    }
  }

  const closeReportModalFn = () => reportModal?.classList.remove('active');
  closeReportModalBtn?.addEventListener('click', closeReportModalFn);
  cancelReportBtn?.addEventListener('click', closeReportModalFn);
  window.addEventListener('click', (e) => {
    if (e.target === reportModal) closeReportModalFn();
  });

  openReportModalBtn?.addEventListener('click', () => {
    reportForm?.reset();
    currentSelectedPhotoBase64 = null;
    if (reportPhotoPreviewContainer) reportPhotoPreviewContainer.style.display = 'none';
    if (reportPhotoPrompt) reportPhotoPrompt.style.display = 'flex';
    
    const todayStr = new Date().toISOString().split('T')[0];
    const repDateInput = document.getElementById('repDate');
    if (repDateInput) repDateInput.value = todayStr;

    reportModal?.classList.add('active');
  });

  reportPhotoDropzone?.addEventListener('click', () => reportPhotoFile?.click());

  reportPhotoFile?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      currentSelectedPhotoBase64 = event.target.result;
      reportPhotoPreviewImg.src = currentSelectedPhotoBase64;
      reportPhotoPrompt.style.display = 'none';
      reportPhotoPreviewContainer.style.display = 'block';
    };
    reader.readAsDataURL(file);
  });

  btnRemovePreview?.addEventListener('click', (e) => {
    e.stopPropagation();
    currentSelectedPhotoBase64 = null;
    reportPhotoFile.value = '';
    reportPhotoPreviewContainer.style.display = 'none';
    reportPhotoPrompt.style.display = 'flex';
  });

  async function loadReportsFeed() {
    if (!reportsFeedContainer) return;

    try {
      const reports = await fetchJsonWithRetry('http://127.0.0.1:8000/api/reports');
      if (!Array.isArray(reports)) return;
      reportsData = reports;

      if (reportsCount) reportsCount.textContent = reports.length;

      const sig = JSON.stringify(reports);
      if (sig === lastReportsSignature) return;
      lastReportsSignature = sig;

      if (reports.length === 0) {
        reportsFeedContainer.innerHTML = `<p style="text-align:center; padding: 30px; color:#64748b;">No safety reports added yet. Click "+ Add Report" to publish the first feed item.</p>`;
        return;
      }

      const defaultPlaceholderImg = 'https://images.unsplash.com/photo-1545459720-aac8509eb02c?auto=format&fit=crop&w=600&q=80';

      reportsFeedContainer.innerHTML = reports.map(r => {
        const savedPhoto = getStoredReportPhoto(r.Report_id) || defaultPlaceholderImg;
        const risk = (r.Risk_level || 'Medium').toLowerCase();

        return `
          <div class="report-feed-card">
            <div class="report-feed-media">
              <img src="${savedPhoto}" alt="Incident at ${r.Location}" />
            </div>
            <div class="report-feed-content">
              <div>
                <div class="report-card-top">
                  <div class="report-card-location">
                    <i class="fa-solid fa-location-dot" style="color: #8b52f8;"></i>
                    ${r.Location}
                  </div>
                  <span class="risk-badge ${risk}">${r.Risk_level} Risk</span>
                </div>
                <p class="report-card-desc">${r.Recommendation}</p>
              </div>

              <div class="report-card-meta">
                <span><i class="fa-regular fa-calendar"></i> ${r.Report_date}</span>
                <span><i class="fa-solid fa-triangle-exclamation" style="color: #f59e0b;"></i> ${r.Violation_count || 0} Violations</span>
                <span><i class="fa-solid fa-car-burst" style="color: #ef4444;"></i> ${r.Accident_count || 0} Accidents</span>
                <span style="margin-left: auto; font-weight: 700;">#REP-${r.Report_id}</span>
              </div>
            </div>
          </div>
        `;
      }).join('');
    } catch (err) {
      console.warn('Error loading reports:', err);
      if (reportsData.length === 0 && !lastReportsSignature) {
        reportsFeedContainer.innerHTML = `<p style="text-align:center; padding: 30px; color:#64748b;">No safety reports added yet. Click "+ Add Report" to publish the first feed item.</p>`;
      }
    }
  }

  reportForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const locVal = document.getElementById('repLocation')?.value.trim();
    if (!locVal) {
      alert('Location is mandatory.');
      return;
    }

    const payload = {
      location: locVal,
      reportDate: document.getElementById('repDate')?.value,
      riskLevel: document.getElementById('repRiskLevel')?.value,
      violationCount: parseInt(document.getElementById('repViolations')?.value, 10) || 0,
      accidentCount: parseInt(document.getElementById('repAccidents')?.value, 10) || 0,
      recommendation: document.getElementById('repDescription')?.value.trim()
    };

    try {
      const res = await fetch('http://127.0.0.1:8000/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) throw new Error('Database insert failed');
      const data = await res.json();

      let photoSaved = true;
      if (currentSelectedPhotoBase64 && data.report_id) {
        try {
          localStorage.setItem(`report_photo_${data.report_id}`, currentSelectedPhotoBase64);
        } catch (storageError) {
          photoSaved = false;
          console.warn('Could not save report photo in browser storage:', storageError);
        }
      }

      closeReportModalFn();
      lastReportsSignature = '';
      await loadReportsFeed();
      alert(photoSaved ? 'Report published to feed successfully!' : 'Report published successfully, but the photo could not be saved in browser storage. Try a smaller image.');
    } catch (err) {
      alert('Error saving report: ' + err.message);
    }
  });

  (async function initializeAppData() {
    await loadAllViolations(false);
    await loadAllAccidents(false);
    await loadViolationTypes();
    await loadReportsFeed();
    await fetchCachedDrivers();
  })();
});
