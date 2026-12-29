export const JS_VOLUNTEERS = String.raw`// ── VOLUNTEERS TAB ────────────────────────────────────────────────────
var _volCurrentTab = 'all';
var _volStatusFilter = 'all';
var _volDupVisible = false;
var _volTemplates = [];
var _volSignupsCache = [];

// ── Ministry labels ───────────────────────────────────────────────────
var VOL_MINISTRY_LABELS = {all:'All',worship:'Worship',events:'Events',education:'Education',
  acceptance:'Acceptance',outreach:'Outreach',transportation:'Transportation',general:'General'};
var VOL_STATUS_LABELS = {new:'New',contacted:'Contacted',confirmed:'Confirmed',declined:'Declined'};

function volShowSection(section, btn) {
  ['signups', 'mroles', 'events', 'templates'].forEach(function(s) {
    var panel = document.getElementById('vol-panel-' + s);
    if (panel) panel.style.display = (s === section) ? '' : 'none';
  });
  document.querySelectorAll('#vol-subnav .vol-subtab-btn').forEach(function(b) {
    b.classList.toggle('active', b === btn);
  });
}

function volSetStatusFilter(status) {
  _volStatusFilter = status;
  volRenderSignupsList();
}

function volRenderStatusPills() {
  var pillsEl = document.getElementById('vol-status-pills');
  if (!pillsEl) return;
  var counts = { all: _volSignupsCache.length, new: 0, contacted: 0, confirmed: 0, declined: 0 };
  _volSignupsCache.forEach(function(s) { var st = s.status || 'new'; if (counts[st] !== undefined) counts[st]++; });
  var order = ['all','new','contacted','confirmed'];
  if (counts.declined) order.push('declined');
  pillsEl.innerHTML = order.map(function(st) {
    var label = st === 'all' ? 'All' : VOL_STATUS_LABELS[st];
    var cls = st === 'all' ? 'background:' + (_volStatusFilter==='all'?'var(--navy)':'var(--linen)') + ';color:' + (_volStatusFilter==='all'?'#fff':'var(--charcoal)') + ';' : '';
    var pillClass = st === 'all' ? '' : ' status-pill status-' + st;
    var activeRing = _volStatusFilter === st ? 'box-shadow:0 0 0 2px rgba(30,45,74,.4);' : '';
    return '<span class="' + pillClass + '" style="cursor:pointer;font-size:.78rem;font-weight:600;padding:4px 12px;border-radius:99px;' + cls + activeRing + '" onclick="volSetStatusFilter(' + jsAttr(st) + ')">' + label + ' (' + counts[st] + ')</span>';
  }).join('');
}

function volLoadSignups() {
  var url = '/admin/api/signups' + (_volCurrentTab !== 'all' ? '?ministry=' + _volCurrentTab : '');
  var listEl = document.getElementById('vol-signups-list');
  if (listEl) listEl.innerHTML = '<span style="color:var(--warm-gray);">Loading…</span>';
  api(url)
    .then(function(d) {
      _volSignupsCache = d.signups || [];
      _volStatusFilter = 'all';
      var titleEl = document.getElementById('vol-signups-title');
      if (titleEl) titleEl.innerHTML = (VOL_MINISTRY_LABELS[_volCurrentTab]||_volCurrentTab) + ' Volunteers <span id="vol-signups-count" style="background:var(--navy);color:#fff;border-radius:99px;padding:1px 8px;font-size:.75rem;margin-left:4px;">' + _volSignupsCache.length + '</span>';
      volRenderStatusPills();
      volRenderSignupsList();
    })
    .catch(function() { if (listEl) listEl.innerHTML = '<span style="color:var(--danger);">Error loading sign-ups.</span>'; });
}

function volSetSignupStatus(id, status, eventId) {
  api('/admin/api/signups/' + id + '/status', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: status }) })
    .then(function(d) {
      if (!d.ok) { alert(d.error || 'Could not update status.'); return; }
      var s = _volSignupsCache.find(function(x){ return x.id === id; });
      if (s) s.status = status;
      if (eventId) volLoadEventRoster(eventId);
      volRenderStatusPills();
      volRenderSignupsList();
    }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

function volRenderSignupsList() {
  var listEl = document.getElementById('vol-signups-list');
  if (!listEl) return;
  var items = _volStatusFilter === 'all' ? _volSignupsCache : _volSignupsCache.filter(function(s){ return (s.status||'new') === _volStatusFilter; });
  if (!items.length) {
    listEl.innerHTML = '<div style="padding:20px 0;text-align:center;color:var(--warm-gray);">No sign-ups' + (_volStatusFilter !== 'all' ? ' with this status' : '') + '.</div>';
    return;
  }
  listEl.innerHTML = items.map(function(s) {
        var roles = []; try { roles = JSON.parse(s.roles || '[]'); } catch {}
        var sundays = []; try { sundays = JSON.parse(s.sundays || '[]'); } catch {}
        var meta = [];
        if (s.email) meta.push('<strong>Email:</strong> <a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a>');
        if (s.phone) meta.push('<strong>Phone:</strong> ' + esc(s.phone));
        if (s.service) meta.push('<strong>Service:</strong> ' + esc(s.service));
        if (sundays.length) meta.push('<strong>Sundays:</strong> ' + sundays.map(esc).join(', '));
        if (s.event_name) meta.push('<strong>Event:</strong> ' + esc(s.event_name));
        if (s.slot_details && s.slot_details.length) {
          var shiftList = s.slot_details.map(function(sl){ return esc(sl.name) + (sl.start_time ? ' (' + esc(sl.start_time) + '–' + esc(sl.end_time) + ')' : ''); }).join(', ');
          meta.push('<strong>Shifts:</strong> ' + shiftList);
        }
        if (s.shirt_wanted) meta.push('<strong>T-shirt:</strong> ' + (s.shirt_size || 'Yes'));
        if (s.sms_reminder_opt_in) meta.push('🔔 Wants a reminder before serving');
        // Person link badge
        var personBadge = s.person_id
          ? '<span style="font-size:.72rem;background:rgba(46,126,166,.12);color:var(--sky-steel);border:1px solid rgba(46,126,166,.25);border-radius:6px;padding:1px 7px;cursor:pointer;" onclick="openPersonProfile(' + s.person_id + ')" title="Open profile">✓ ' + esc(s.linked_person_name || 'Person') + '</span>'
          : '<span style="font-size:.72rem;color:var(--warm-gray);">Not in People</span>';
        // Contact count badge
        var contactBadge = s.contact_count > 0
          ? '<span style="font-size:.72rem;background:rgba(39,174,96,.1);color:var(--success);border:1px solid rgba(39,174,96,.25);border-radius:6px;padding:1px 7px;" title="Last: ' + esc((s.contacted_at||'').slice(0,10)) + '">✉ ' + s.contact_count + '×</span>'
          : '';
        var status = s.status || 'new';
        var statusSelect = '<select class="status-pill status-' + status + '" onchange="volSetSignupStatus(' + s.id + ',this.value)" onclick="event.stopPropagation()">'
          + Object.keys(VOL_STATUS_LABELS).map(function(st) { return '<option value="' + st + '"' + (st===status?' selected':'') + '>' + VOL_STATUS_LABELS[st] + '</option>'; }).join('')
          + '</select>';
        return '<div style="background:var(--white);border:1px solid var(--border);border-radius:10px;padding:12px 14px;margin-bottom:8px;">'
          + '<div class="vol-sig-head">'
          + '<div class="vol-sig-ident"><div style="font-weight:600;font-size:.92rem;">' + esc(s.name) + '</div>'
          + '<div style="font-size:.72rem;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--sky-steel);">' + esc(s.ministry) + '</div>'
          + '<div style="display:flex;gap:5px;margin-top:4px;flex-wrap:wrap;">' + personBadge + (contactBadge ? ' ' + contactBadge : '') + '</div>'
          + '</div>'
          + '<div class="vol-sig-actions">'
          + statusSelect
          + '<span style="font-size:.75rem;color:var(--warm-gray);">' + esc((s.created_at||'').slice(0,10)) + '</span>'
          + '<button class="btn-secondary" style="font-size:.75rem;padding:2px 8px;" onclick="volOpenLinkPerson(' + s.id + ',' + jsAttr(s.name) + ',' + jsAttr(s.email) + ',' + (s.person_id||'null') + ',' + jsAttr(s.linked_person_name||'') + ')" title="Link to person record">'
          + (s.person_id ? '↩ Relink' : '+ Link') + '</button>'
          + (s.email ? '<button class="btn-secondary" style="font-size:.75rem;padding:2px 8px;color:var(--teal);border-color:rgba(46,126,166,.3);" data-sig-id="' + s.id + '" data-sig-name="' + esc(s.name) + '" data-sig-email="' + esc(s.email) + '" data-sig-ministry="' + esc(s.ministry) + '" onclick="volOpenSendEmail(this)">✉ Email</button>' : '')
          + '<button class="btn-secondary" style="font-size:.75rem;padding:2px 8px;color:var(--danger);border-color:rgba(192,57,43,.3);" onclick="volDeleteSignup(' + s.id + ')">Remove</button>'
          + '</div></div>'
          + (meta.length ? '<div style="font-size:.82rem;color:var(--muted);margin-top:6px;line-height:1.6;">' + meta.join(' &nbsp;&bull;&nbsp; ') + '</div>' : '')
          + (roles.length ? '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;">' + roles.map(function(r){ return '<span style="background:rgba(30,45,74,.07);border:1px solid var(--border);border-radius:6px;padding:2px 8px;font-size:.78rem;">' + esc(r) + '</span>'; }).join('') + '</div>' : '')
          + (s.notes ? '<div style="font-size:.82rem;color:var(--muted);font-style:italic;margin-top:4px;">"' + esc(s.notes) + '"</div>' : '')
          + '</div>';
      }).join('');
}

function volDeleteSignup(id) {
  if (!confirm('Remove this volunteer sign-up?')) return;
  api('/admin/api/signups/' + id, { method: 'DELETE' })
    .then(function() { volLoadSignups(); }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

function volDupGroupWhere(g) {
  return g.event_id ? (g.event_name || ('event #' + g.event_id)) : (g.ministry || 'ministry interest');
}

function volDupGroupRowsHtml(rows, labelField) {
  return rows.map(function(s) {
    var roles = Array.isArray(s.roles) ? s.roles : [];
    var label = labelField === 'email' ? (s.email || '') : (s.name || '');
    return '<div style="font-size:.8rem;color:var(--text);padding:2px 0;">' + esc(label) + (roles.length ? ' • ' + roles.map(esc).join(', ') : '')
      + ' <span style="color:var(--muted);">' + esc((s.created_at || '').slice(0, 10)) + '</span>'
      + ' <button class="btn-secondary" style="font-size:.72rem;padding:1px 7px;margin-left:6px;color:var(--danger);" onclick="volDeleteSignup(' + s.id + ')">Remove</button></div>';
  }).join('');
}

function volToggleDuplicates() {
  _volDupVisible = !_volDupVisible;
  var panel = document.getElementById('vol-duplicates-panel');
  var btn = document.getElementById('vol-dup-btn');
  if (!_volDupVisible) { panel.style.display = 'none'; if (btn) btn.textContent = 'Show Duplicates'; return; }
  if (btn) btn.textContent = 'Hide Duplicates';
  volRenderDuplicatesPanel();
}

function volRenderDuplicatesPanel() {
  var panel = document.getElementById('vol-duplicates-panel');
  api('/admin/api/signups/duplicates')
    .then(function(data) {
      var groups = data.groups || [];
      var possible = data.possible_groups || [];
      var listEl = document.getElementById('vol-duplicates-list');
      if (!listEl) { if (panel) panel.style.display = ''; return; }
      if (!groups.length && !possible.length) {
        listEl.innerHTML = '<p style="font-size:.88rem;color:var(--muted);">No duplicate sign-ups found.</p>';
        if (panel) panel.style.display = '';
        return;
      }
      var html = '';
      if (groups.length) {
        html += groups.map(function(g) {
          var ids = g.signups.map(function(s) { return s.id; }).join(',');
          return '<div style="margin-bottom:10px;padding:8px 10px;background:#fff;border-radius:8px;border:1px solid var(--border);">'
            + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">'
            + '<div style="font-weight:600;font-size:.85rem;color:var(--warning);">' + esc(g.email) + ' — ' + g.count + ' sign-ups for ' + esc(volDupGroupWhere(g)) + '</div>'
            + '<button class="btn-secondary" style="font-size:.72rem;padding:2px 9px;" onclick="volMergeSignupIds(\'' + ids + '\')">Merge</button>'
            + '</div>'
            + volDupGroupRowsHtml(g.signups, 'name')
            + '</div>';
        }).join('');
      }
      if (possible.length) {
        html += '<h4 style="font-size:.85rem;font-weight:600;color:var(--warning);margin:14px 0 8px;">Possible duplicates — same name, different email</h4>'
          + '<p style="font-size:.76rem;color:var(--warning);margin:-4px 0 10px;">A shared name isn\'t proof of a shared person — check the emails before merging.</p>'
          + possible.map(function(g) {
            var ids = g.signups.map(function(s) { return s.id; }).join(',');
            return '<div style="margin-bottom:10px;padding:8px 10px;background:#fff;border-radius:8px;border:1px solid var(--error-bg);">'
              + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">'
              + '<div style="font-weight:600;font-size:.85rem;color:var(--warning);">' + esc(g.name) + ' — ' + g.count + ' sign-ups for ' + esc(volDupGroupWhere(g)) + '</div>'
              + '<button class="btn-secondary" style="font-size:.72rem;padding:2px 9px;" onclick="volMergeSignupIds(\'' + ids + '\')">Merge</button>'
              + '</div>'
              + volDupGroupRowsHtml(g.signups, 'email')
              + '</div>';
          }).join('');
      }
      listEl.innerHTML = html;
      if (panel) panel.style.display = '';
    })
    .catch(function() {
      var listEl = document.getElementById('vol-duplicates-list');
      if (listEl) listEl.innerHTML = '<p style="font-size:.88rem;color:var(--danger);">Error loading data.</p>';
      if (panel) panel.style.display = '';
    });
}

// Merges one specific group's sign-ups (a comma-separated id list, from
// either the "same email" or "possible duplicate" section above) — the
// per-group counterpart to the bulk volMergeDuplicateSignups() below.
function volMergeSignupIds(idsCsv) {
  var ids = idsCsv.split(',').map(function(s) { return parseInt(s, 10); }).filter(function(n) { return Number.isInteger(n); });
  if (ids.length < 2) return;
  if (!confirm('Merge these ' + ids.length + ' sign-ups into one? Every shift and role is kept; the extra rows are removed. This cannot be undone.')) return;
  api('/admin/api/signups/merge', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: ids }),
  }).then(function(res) {
    if (res && res.error) { alert(res.error); return; }
    loadSignups();
    if (_volDupVisible) volRenderDuplicatesPanel();
  }).catch(function() { alert('Could not merge those sign-ups. Please try again.'); });
}

// One-time cleanup for sign-ups created before an additional shift/role
// merged into an existing sign-up instead of being rejected as "already
// signed up" — consolidates any (email, event) pair, or off-event (email,
// ministry-interest) pair, still sitting as separate rows. Preview-then-
// confirm, same pattern as the giving tab's force-remove-orphans tool.
function volMergeDuplicateSignups() {
  var btn = document.getElementById('vol-merge-dup-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
  api('/admin/api/signups/duplicates')
    .then(function(data) {
      var groups = data.groups || [];
      if (btn) { btn.disabled = false; btn.textContent = 'Merge Duplicate Sign-ups…'; }
      if (!groups.length) { alert('No duplicate sign-ups found — nothing to merge.'); return; }
      var lines = groups.slice(0, 12).map(function(g) {
        var where = g.event_id ? (g.event_name || ('event #' + g.event_id)) : (g.ministry || 'ministry interest');
        return '• ' + g.email + ' — ' + g.count + ' sign-ups for ' + where;
      });
      if (groups.length > 12) lines.push('…and ' + (groups.length - 12) + ' more.');
      var msg = 'Found ' + groups.length + ' email' + (groups.length === 1 ? '' : 's') + ' with duplicate sign-ups:\n\n'
        + lines.join('\n')
        + '\n\nMerging combines each person\'s duplicate rows into one — every shift and role they picked is kept, nothing is dropped, and the extra rows are removed. This cannot be undone. Merge now?';
      if (!confirm(msg)) return;
      if (btn) { btn.disabled = true; btn.textContent = 'Merging…'; }
      api('/admin/api/signups/merge-duplicates', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm_count: groups.length }),
      }).then(function(res) {
        if (btn) { btn.disabled = false; btn.textContent = 'Merge Duplicate Sign-ups…'; }
        if (res && res.error) { alert(res.error + ' Please try again — the duplicate count may have changed.'); return; }
        alert('Merged ' + res.groups_merged + ' duplicate sign-up' + (res.groups_merged === 1 ? '' : 's') + ' (' + res.signups_removed + ' extra row' + (res.signups_removed === 1 ? '' : 's') + ' removed).');
        loadSignups();
        if (_volDupVisible) volRenderDuplicatesPanel();
      }).catch(function() {
        if (btn) { btn.disabled = false; btn.textContent = 'Merge Duplicate Sign-ups…'; }
        alert('Could not merge duplicates. Please try again.');
      });
    })
    .catch(function() {
      if (btn) { btn.disabled = false; btn.textContent = 'Merge Duplicate Sign-ups…'; }
      alert('Could not check for duplicates. Please try again.');
    });
}

// ── LINK PERSON MODAL ─────────────────────────────────────────────────
var _volLinkSignupId = 0;
var _volLinkDebounce = null;
var _volLinkSeq = 0;

function volOpenLinkPerson(signupId, name, email, currentPersonId, currentPersonName) {
  _volLinkSignupId = signupId;
  document.getElementById('vol-link-signup-name').textContent = name;
  var searchEl = document.getElementById('vol-link-search');
  // Search by name, not email — a sign-up's email is often a work/personal
  // address that never made it into the person's own record, where their
  // name always will have.
  if (searchEl) { searchEl.value = name || email; }
  document.getElementById('vol-link-results').innerHTML = '';
  document.getElementById('vol-link-current').style.display = currentPersonId ? '' : 'none';
  if (currentPersonId) {
    document.getElementById('vol-link-current-name').textContent = currentPersonName || 'Person #' + currentPersonId;
    document.getElementById('vol-link-current-id').textContent = currentPersonId;
  }
  openModal('vol-link-person-modal');
  if (name || email) volSearchPeople();
}

// Debounced live search as the admin types, matching the People tab's own
// search box (debouncePeople()) — the field previously only searched on
// Enter/the Search button, which read as unresponsive ("finicky") since
// nothing visibly happened while typing.
function volLinkSearchInput() {
  clearTimeout(_volLinkDebounce);
  _volLinkDebounce = setTimeout(volSearchPeople, 300);
}

function volSearchPeople() {
  var q = (document.getElementById('vol-link-search')||{}).value || '';
  var resultsEl = document.getElementById('vol-link-results');
  if (!q.trim()) { if (resultsEl) resultsEl.innerHTML = ''; return; }
  if (resultsEl) resultsEl.innerHTML = '<span style="color:var(--warm-gray);font-size:.85rem;">Searching…</span>';
  var seq = ++_volLinkSeq;
  api('/admin/api/people?q=' + encodeURIComponent(q) + '&limit=10&archived=0')
    .then(function(d) {
      if (seq !== _volLinkSeq) return; // a newer keystroke's search has already landed
      var people = d.people || [];
      if (!people.length) {
        if (resultsEl) resultsEl.innerHTML = '<div style="font-size:.85rem;color:var(--warm-gray);padding:6px 0;">No matches found.</div>';
        return;
      }
      if (resultsEl) resultsEl.innerHTML = people.map(function(p) {
        var label = esc(p.first_name + ' ' + p.last_name) + ' <span style="color:var(--warm-gray);font-size:.8rem;">(' + esc(p.member_type || '') + (p.email ? ' · ' + esc(p.email) : '') + ')</span>';
        return '<div style="display:flex;align-items:center;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--linen);">'
          + '<span style="font-size:.85rem;">' + label + '</span>'
          + '<button class="btn-primary" style="font-size:.75rem;padding:2px 10px;" onclick="volDoLinkPerson(' + p.id + ')">Link</button>'
          + '</div>';
      }).join('');
    });
}

function volDoLinkPerson(personId) {
  api('/admin/api/signups/' + _volLinkSignupId + '/link-person', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ person_id: personId })
  }).then(function(d) {
    if (!d.ok) { alert(d.error || 'Link failed'); return; }
    closeModal('vol-link-person-modal');
    volLoadSignups();
  }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

function volDoCreatePerson() {
  if (!confirm('Create a new Visitor profile from this sign-up data?')) return;
  api('/admin/api/signups/' + _volLinkSignupId + '/link-person', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ create: true })
  }).then(function(d) {
    if (!d.ok) { alert(d.error || 'Create failed'); return; }
    closeModal('vol-link-person-modal');
    volLoadSignups();
  }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

function volDoUnlinkPerson() {
  if (!confirm('Remove the link to this person?')) return;
  api('/admin/api/signups/' + _volLinkSignupId + '/link-person', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ person_id: null, unlink: true })
  }).then(function(d) {
    if (!d.ok) { alert(d.error || 'Unlink failed'); return; }
    closeModal('vol-link-person-modal');
    volLoadSignups();
  }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

// ── SEND EMAIL MODAL ──────────────────────────────────────────────────
var _volSendSignupId = 0;
var _volSendName = '';
var _volSendEmail = '';
var _volSendMinistry = '';
var _volSendRoles = '';
var _volSendService = '';
var _volSendSundays = '';
var _volSendNotes = '';

function volOpenSendEmail(btn) {
  var signupId = parseInt(btn.dataset.sigId, 10);
  var name     = btn.dataset.sigName;
  var email    = btn.dataset.sigEmail;
  var ministry = btn.dataset.sigMinistry;
  _volSendSignupId = signupId;
  _volSendName = name;
  _volSendEmail = email;
  _volSendMinistry = ministry;
  // Look up extra signup data from cache
  var cached = _volSignupsCache.find(function(s) { return s.id === signupId; });
  if (cached) {
    var roles = []; try { roles = JSON.parse(cached.roles || '[]'); } catch {}
    var sundays = []; try { sundays = JSON.parse(cached.sundays || '[]'); } catch {}
    _volSendRoles   = roles.join(', ');
    _volSendService = cached.service || '';
    _volSendSundays = sundays.join(', ');
    _volSendNotes   = cached.notes || '';
  } else {
    _volSendRoles = _volSendService = _volSendSundays = _volSendNotes = '';
  }
  document.getElementById('vol-send-to').textContent = name + ' <' + email + '>';
  // Reset fields
  document.getElementById('vol-send-subject').value = '';
  document.getElementById('vol-send-body').value = '';
  document.getElementById('vol-send-status').textContent = '';
  document.getElementById('vol-send-template-select').value = '';
  openModal('vol-send-email-modal');
  // Load templates if not yet loaded
  if (!_volTemplates.length) {
    volLoadTemplates(function() { volPopulateTemplateSelect(); });
  } else {
    volPopulateTemplateSelect();
  }
}

function volPopulateTemplateSelect() {
  var sel = document.getElementById('vol-send-template-select');
  if (!sel) return;
  // Filter to matching ministry or 'all' templates
  var relevant = _volTemplates.filter(function(t) { return !t.ministry || t.ministry === _volSendMinistry || t.ministry === 'all'; });
  var others = _volTemplates.filter(function(t) { return t.ministry && t.ministry !== _volSendMinistry && t.ministry !== 'all'; });
  var options = '<option value="">— Select a template —</option>';
  if (relevant.length) {
    options += '<optgroup label="This ministry">' + relevant.map(function(t) { return '<option value="' + t.id + '">' + esc(t.name) + '</option>'; }).join('') + '</optgroup>';
  }
  if (others.length) {
    options += '<optgroup label="Other ministries">' + others.map(function(t) { return '<option value="' + t.id + '">' + esc(t.name) + ' (' + esc(VOL_MINISTRY_LABELS[t.ministry]||t.ministry) + ')</option>'; }).join('') + '</optgroup>';
  }
  sel.innerHTML = options;
}

function volApplyTemplate() {
  var sel = document.getElementById('vol-send-template-select');
  var tid = sel ? parseInt(sel.value) : 0;
  if (!tid) return;
  var tmpl = _volTemplates.find(function(t) { return t.id === tid; });
  if (!tmpl) return;
  // Variable substitution
  var parts = _volSendName.trim().split(/\s+/);
  var firstName = parts[0] || _volSendName;
  var lastName = parts.slice(1).join(' ');
  var ministryLabel = VOL_MINISTRY_LABELS[_volSendMinistry] || _volSendMinistry || '';
  function subst(str) {
    return str.replace(/\{\{first_name\}\}/g, firstName)
              .replace(/\{\{last_name\}\}/g, lastName)
              .replace(/\{\{name\}\}/g, _volSendName)
              .replace(/\{\{ministry\}\}/g, ministryLabel)
              .replace(/\{\{roles\}\}/g, _volSendRoles)
              .replace(/\{\{service\}\}/g, _volSendService)
              .replace(/\{\{sundays\}\}/g, _volSendSundays)
              .replace(/\{\{notes\}\}/g, _volSendNotes);
  }
  document.getElementById('vol-send-subject').value = subst(tmpl.subject);
  document.getElementById('vol-send-body').value = subst(tmpl.body);
}

function volDoSendEmail() {
  var subject = (document.getElementById('vol-send-subject').value || '').trim();
  var body    = (document.getElementById('vol-send-body').value    || '').trim();
  var statusEl = document.getElementById('vol-send-status');
  if (!subject || !body) { if (statusEl) { statusEl.style.color = 'var(--danger)'; statusEl.textContent = 'Subject and message are required.'; } return; }
  var btn = document.getElementById('vol-send-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
  if (statusEl) { statusEl.style.color = ''; statusEl.textContent = ''; }
  api('/admin/api/signups/' + _volSendSignupId + '/send-email', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject: subject, body: body })
  }).then(function(d) {
    if (btn) { btn.disabled = false; btn.textContent = 'Send'; }
    if (d.ok) {
      if (statusEl) { statusEl.style.color = 'var(--teal)'; statusEl.textContent = '✓ Sent to ' + _volSendEmail; }
      setTimeout(function() { closeModal('vol-send-email-modal'); volLoadSignups(); }, 1200);
    } else {
      if (statusEl) { statusEl.style.color = 'var(--danger)'; statusEl.textContent = d.error || 'Send failed.'; }
    }
  }).catch(function() {
    if (btn) { btn.disabled = false; btn.textContent = 'Send'; }
    if (statusEl) { statusEl.style.color = 'var(--danger)'; statusEl.textContent = 'Network error.'; }
  });
}

// ── EMAIL TEMPLATE MANAGEMENT ─────────────────────────────────────────
var _volEditingTemplateId = 0;

function volLoadTemplates(cb) {
  api('/admin/api/volunteer-templates').then(function(d) {
    _volTemplates = d.templates || [];
    volRenderTemplates();
    if (cb) cb();
  });
}

function volRenderTemplates() {
  var listEl = document.getElementById('vol-templates-list');
  if (!listEl) return;
  if (!_volTemplates.length) {
    listEl.innerHTML = '<div style="font-size:.85rem;color:var(--warm-gray);padding:10px 0;">No templates yet. Add one below.</div>';
    return;
  }
  listEl.innerHTML = _volTemplates.map(function(t) {
    var ministryLabel = t.ministry ? ' <span style="font-size:.72rem;color:var(--sky-steel);text-transform:uppercase;letter-spacing:.05em;">(' + esc(VOL_MINISTRY_LABELS[t.ministry]||t.ministry) + ')</span>' : '';
    return '<div class="vol-tpl-row">'
      + '<div style="min-width:0;">'
      + '<div style="font-weight:600;font-size:.88rem;">' + esc(t.name) + ministryLabel + '</div>'
      + '<div style="font-size:.8rem;color:var(--muted);margin-top:2px;">' + esc(t.subject) + '</div>'
      + '</div>'
      + '<div style="display:flex;gap:5px;flex-shrink:0;">'
      + '<button class="btn-secondary" style="font-size:.75rem;padding:2px 8px;" onclick="volEditTemplate(' + t.id + ')">Edit</button>'
      + '<button class="btn-secondary" style="font-size:.75rem;padding:2px 8px;color:var(--danger);border-color:rgba(192,57,43,.3);" onclick="volDeleteTemplate(' + t.id + ')">Del</button>'
      + '</div>'
      + '</div>';
  }).join('');
}

function volEditTemplate(id) {
  var tmpl = _volTemplates.find(function(t) { return t.id === id; });
  if (!tmpl) return;
  _volEditingTemplateId = id;
  document.getElementById('vol-tmpl-name').value = tmpl.name;
  document.getElementById('vol-tmpl-ministry').value = tmpl.ministry || '';
  document.getElementById('vol-tmpl-subject').value = tmpl.subject;
  document.getElementById('vol-tmpl-body').value = tmpl.body;
  document.getElementById('vol-tmpl-save-btn').textContent = 'Save Changes';
  document.getElementById('vol-tmpl-cancel-btn').style.display = '';
  document.getElementById('vol-tmpl-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function volCancelEditTemplate() {
  _volEditingTemplateId = 0;
  ['vol-tmpl-name','vol-tmpl-subject','vol-tmpl-body'].forEach(function(id){ var el=document.getElementById(id); if(el)el.value=''; });
  document.getElementById('vol-tmpl-ministry').value = '';
  document.getElementById('vol-tmpl-save-btn').textContent = 'Add Template';
  document.getElementById('vol-tmpl-cancel-btn').style.display = 'none';
}

function volSaveTemplate() {
  var name    = (document.getElementById('vol-tmpl-name').value || '').trim();
  var ministry= (document.getElementById('vol-tmpl-ministry').value || '');
  var subject = (document.getElementById('vol-tmpl-subject').value || '').trim();
  var body    = (document.getElementById('vol-tmpl-body').value || '').trim();
  if (!name || !subject || !body) { alert('Name, subject, and body are required.'); return; }
  var method = _volEditingTemplateId ? 'PUT' : 'POST';
  var url = '/admin/api/volunteer-templates' + (_volEditingTemplateId ? '/' + _volEditingTemplateId : '');
  api(url, {
    method: method, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name, ministry: ministry, subject: subject, body: body })
  }).then(function(d) {
    if (!d.ok && !d.id) { alert(d.error || 'Save failed'); return; }
    volCancelEditTemplate();
    volLoadTemplates();
  }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

function volDeleteTemplate(id) {
  if (!confirm('Delete this template?')) return;
  api('/admin/api/volunteer-templates/' + id, { method: 'DELETE' })
    .then(function() { volLoadTemplates(); }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

// ── EVENTS (master-detail shell + day-grouped shift modal) ────────────
var _volEventsCache = [];
var _volActiveEventId = null;
var _volEditingShift = null; // { eventId, roleId, dayDate } — roleId null means "add new"

function volLoadEvents(selectEvId) {
  api('/admin/api/events')
    .then(function(data) {
      _volEventsCache = data.events || [];
      var cntEl = document.getElementById('vol-events-count');
      if (cntEl) cntEl.textContent = _volEventsCache.length;
      if (selectEvId) _volActiveEventId = selectEvId;
      else if (!_volActiveEventId || !_volEventsCache.some(function(e){return e.id===_volActiveEventId;})) {
        _volActiveEventId = _volEventsCache.length ? _volEventsCache[0].id : null;
      }
      volRenderEventsList();
      volRenderEventDetail();
    })
    .catch(function() {
      var listEl = document.getElementById('vol-events-list');
      if (listEl) listEl.innerHTML = '<span style="color:var(--danger);">Error loading events.</span>';
    });
}

function volRenderEventsList() {
  var listEl = document.getElementById('vol-events-list');
  if (!listEl) return;
  if (!_volEventsCache.length) {
    listEl.innerHTML = '<div style="padding:20px 10px;text-align:center;color:var(--warm-gray);font-size:.85rem;">No events yet.</div>';
    return;
  }
  listEl.innerHTML = _volEventsCache.map(function(ev) {
    return '<div class="ev-list-row' + (ev.id===_volActiveEventId?' active':'') + '" onclick="volSelectEvent(' + ev.id + ')">'
      + '<div class="ev-list-name">' + esc(ev.name) + '</div>'
      + '<div class="ev-list-meta">' + (ev.event_date ? fmtDate(ev.event_date) : 'No date') + ' &middot; ' + (ev.hidden ? 'Hidden' : 'Visible') + '</div>'
      + '</div>';
  }).join('');
}

function volSelectEvent(evId) {
  _volActiveEventId = evId;
  volRenderEventsList();
  volRenderEventDetail();
}

function volActiveEvent() { return _volEventsCache.find(function(e){ return e.id === _volActiveEventId; }) || null; }

function volEventDayGroups(ev) {
  var groups = {}, order = [];
  (ev.roles||[]).forEach(function(r) {
    var key = r.role_date || '';
    if (!(key in groups)) { groups[key] = []; order.push(key); }
    groups[key].push(r);
  });
  order.sort(function(a,b){ return a < b ? -1 : a > b ? 1 : 0; });
  return order.map(function(dateStr){ return { date: dateStr, roles: groups[dateStr] }; });
}

// Short-link placeholder text: guess from the event's own name (matches the
// site's existing single-word slug convention — "christmasmarket", "foodpantry")
// instead of always showing the same hardcoded example regardless of event.
function volSuggestSlug(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function volRenderEventDetail() {
  var detailEl = document.getElementById('vol-event-detail');
  if (!detailEl) return;
  var ev = volActiveEvent();
  if (!ev) { detailEl.innerHTML = '<div style="padding:20px 10px;text-align:center;color:var(--warm-gray);font-size:.85rem;">Select an event, or add a new one.</div>'; return; }
  var useTs = (ev.use_time_slots === undefined || ev.use_time_slots === null) ? 1 : ev.use_time_slots;
  // can_edit comes from the server: admin/staff on every event, a Volunteer account only on
  // the events it coordinates. The routes check again; this only decides what is drawn.
  var canEdit = ev.can_edit !== false;
  var canDelete = _userRole === 'admin' || _userRole === 'staff';

  var topBar = '<div class="ev-detail-topbar">'
    + '<span class="' + (ev.hidden ? 'ev-badge-hidden' : 'ev-badge-visible') + '">' + (ev.hidden ? 'Hidden' : 'Visible on site') + '</span>'
    + (canEdit ? '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">'
      + '<button class="ev-btn-secondary" onclick="volOpenRemindModal(' + ev.id + ',null)">Email volunteers</button>'
      + '<button class="ev-btn-secondary" onclick="volPrintRoster(' + ev.id + ')" title="A printable list of every shift and who is on it">Print roster</button>'
      + '<button class="ev-btn-secondary" onclick="volDownloadRoster(' + ev.id + ')" title="Every shift and who is on it, as a spreadsheet file">Download roster</button>'
      + '<button class="ev-btn-secondary" onclick="volOpenPastModal(' + ev.id + ')">Past volunteers</button>'
      + '<a href="/coordinator-guide" target="_blank" rel="noopener" style="font-size:.78rem;font-weight:600;color:var(--sky-steel);text-decoration:none;">Coordinator guide</a>'
      + '<button class="ev-btn-secondary" onclick="volToggleEventVisibility(' + ev.id + ',' + (ev.hidden?0:1) + ')">' + (ev.hidden?'Show event':'Hide event') + '</button>'
      + (canDelete ? '<a href="javascript:void(0)" class="ev-delete-link" onclick="volDeleteEvent(' + ev.id + ')">Delete</a>' : '')
      + '<button class="ev-btn-primary" onclick="volSaveEvent(' + ev.id + ')">Save changes</button>'
      + '</div>' : '<span style="font-size:.78rem;color:var(--warm-gray);">View only</span>')
    + '</div>';

  var slugUrl = 'serve.timothystl.org/' + (ev.slug || '');
  var fields = '<div class="ev-field-row">'
    + '<div><label>Event name</label><input type="text" id="vol-ev-name" value="' + esc(ev.name) + '"></div>'
    + '<div><label>Date</label><input type="date" id="vol-ev-date" value="' + esc(ev.event_date||'') + '"></div>'
    + '</div>'
    + '<div class="ev-field-row" style="grid-template-columns:1fr;margin-bottom:10px;"><div><label>Description</label><textarea id="vol-ev-desc" style="min-height:56px;">' + esc(ev.description||'') + '</textarea></div></div>'
    + '<div class="ev-field-row" style="grid-template-columns:1fr;margin-bottom:10px;"><div>'
    + '<label>Short link <span style="font-weight:400;text-transform:none;letter-spacing:0;">(optional)</span></label>'
    + '<div style="display:flex;align-items:center;gap:8px;">'
    + '<span style="font-size:.82rem;color:var(--warm-gray);white-space:nowrap;">serve.timothystl.org/</span>'
    + '<input type="text" id="vol-ev-slug" value="' + esc(ev.slug||'') + '" placeholder="' + esc(volSuggestSlug(ev.name)) + '" style="flex:1;min-width:0;">'
    + (ev.slug ? '<button type="button" class="ev-btn-secondary" style="padding:6px 10px;font-size:.75rem;white-space:nowrap;" onclick="volCopyEventLink(this,\'' + slugUrl.replace(/'/g,'') + '\')">Copy link</button>' : '')
    + '</div></div></div>'
    + '<div style="display:flex;align-items:center;gap:6px;margin-bottom:14px;"><input type="checkbox" id="vol-ev-ts"' + (useTs ? ' checked' : '') + ' style="width:auto;margin:0;" onchange="volSaveEvent(' + ev.id + ')"><label for="vol-ev-ts" style="font-size:.82rem;cursor:pointer;">Roles have scheduled time slots</label></div>';

  var body;
  if (useTs) {
    var groups = volEventDayGroups(ev);
    body = groups.map(function(g) {
      var label = g.date ? volFormatDayLabel(g.date) : 'No date set';
      var lastIdx = g.roles.length - 1;
      var dateArg = "'" + (g.date||'').replace(/'/g,'') + "'";
      return '<div class="ev-day-header"><h4>Shifts &mdash; ' + esc(label) + '</h4>'
        + (canEdit ? '<div style="display:flex;gap:6px;">'
          + (g.roles.length > 1 ? '<button class="ev-btn-secondary" style="padding:6px 12px;font-size:.75rem;" title="Put this day\'s shifts in order of start time" onclick="volSortDayByTime(' + ev.id + ',' + dateArg + ')">Sort by time</button>' : '')
          + '<button class="ev-btn-secondary" style="padding:6px 12px;font-size:.75rem;" onclick="volOpenShiftModal(' + ev.id + ',' + dateArg + ',null)">+ Add shift</button></div>' : '') + '</div>'
        + g.roles.map(function(r, idx) {
            // Up/down arrows: the only thing that moves a shift. Editing one never does.
            var moveBtns = canEdit && g.roles.length > 1
              ? '<div class="ev-move" style="display:flex;flex-direction:column;gap:2px;">'
                + '<button type="button" title="Move up" aria-label="Move ' + esc(r.name) + ' up"' + (idx === 0 ? ' disabled' : '') + ' onclick="event.stopPropagation();volMoveShift(' + ev.id + ',' + r.id + ',-1)">&#9650;</button>'
                + '<button type="button" title="Move down" aria-label="Move ' + esc(r.name) + ' down"' + (idx === lastIdx ? ' disabled' : '') + ' onclick="event.stopPropagation();volMoveShift(' + ev.id + ',' + r.id + ',1)">&#9660;</button>'
                + '</div>'
              : '';
            var pct = r.slots > 0 ? Math.round(((r.filled_count||0) / r.slots) * 100) : 0;
            var full = r.slots > 0 && (r.filled_count||0) >= r.slots;
            var barColor = full ? '#8C8880' : '#4A5E3A';
            return '<div class="ev-shift-row"' + (canEdit ? ' onclick="volOpenShiftModal(' + ev.id + ',' + dateArg + ',' + r.id + ')"' : ' style="cursor:default;"') + '>'
              + '<div style="display:flex;gap:8px;align-items:flex-start;">' + moveBtns + '<div><div class="ev-shift-name">' + esc(r.name) + '</div>'
                + (r.start_time ? '<div class="ev-shift-time">' + esc(r.start_time) + '&ndash;' + esc(r.end_time||'') + '</div>' : '')
                + (r.lead ? '<div class="ev-shift-time">Lead &middot; ' + esc(r.lead) + '</div>' : '')
                + '</div></div>'
              + '<div class="ev-fill-bar"><div style="width:' + pct + '%;background:' + barColor + ';"></div></div>'
              + '<div class="ev-fill-count" style="color:' + barColor + ';">' + (r.filled_count||0) + ' / ' + (r.slots||0) + '</div>'
              + (canEdit ? '<div class="ev-edit-link">Edit</div>' : '<div></div>')
              // Who took this shift, filled in by volLoadShiftNames() once the roster arrives.
              + '<div class="ev-shift-who" id="vol-shift-who-' + r.id + '" style="grid-column:1/-1;font-size:.76rem;color:var(--ev-muted);line-height:1.5;"></div>'
              + '</div>';
          }).join('');
    }).join('') || '<p style="font-size:.85rem;color:var(--warm-gray);margin-bottom:10px;">No shifts yet.</p>';
    if (canEdit) body += '<div style="margin-top:10px;"><button class="ev-btn-secondary" onclick="volOpenShiftModal(' + ev.id + ',null,null)">+ Add shift on a new day</button></div>';
  } else {
    // Simple (non-shift) event: role checkboxes, still live-editable per row (unchanged pattern —
    // out of scope per the shift-modal handoff, which only covers time-slotted events).
    body = '<div id="vol-roles-list-' + ev.id + '">'
      + (ev.roles||[]).map(function(r) {
          return '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid var(--linen);" id="vol-role-row-' + r.id + '">'
            + '<span style="font-size:.72rem;font-weight:600;color:var(--sky-steel);white-space:nowrap;min-width:36px;text-align:center;">' + (r.filled_count||0) + '/' + (r.slots||'∞') + '</span>'
            + '<input type="text" class="form-input" style="flex:1;min-width:100px;" id="vol-role-name-' + r.id + '" value="' + esc(r.name) + '" placeholder="Role name">'
            + '<input type="text" class="form-input" style="flex:2;min-width:120px;" id="vol-role-desc-' + r.id + '" value="' + esc(r.description||'') + '" placeholder="Description">'
            + '<input type="number" class="form-input" style="flex:0 0 56px;" id="vol-role-slots-' + r.id + '" value="' + (r.slots||0) + '" min="0" title="Slots">'
            + '<button class="btn-secondary" style="font-size:.78rem;padding:4px 10px;" onclick="volSaveRole(' + ev.id + ',' + r.id + ')">Save</button>'
            + '<button class="btn-secondary" style="font-size:.78rem;padding:4px 8px;color:var(--danger);" onclick="volDeleteRole(' + ev.id + ',' + r.id + ')">Del</button>'
            + '</div>';
        }).join('')
      + '</div>'
      + '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">'
      + '<input type="text" class="form-input" style="flex:1;min-width:100px;" id="vol-new-role-name-' + ev.id + '" placeholder="Role name…">'
      + '<input type="text" class="form-input" style="flex:2;min-width:120px;" id="vol-new-role-desc-' + ev.id + '" placeholder="Description…">'
      + '<input type="number" class="form-input" style="flex:0 0 56px;" id="vol-new-role-slots-' + ev.id + '" value="0" min="0" title="Slots">'
      + '<button class="btn-primary" style="font-size:.8rem;" onclick="volAddRole(' + ev.id + ')">+ Role</button>'
      + '</div>';
    var totalSlots = (ev.roles||[]).reduce(function(sum,r){ return sum + (r.slots||0); }, 0);
    var totalFilled = (ev.roles||[]).reduce(function(sum,r){ return sum + (r.filled_count||0); }, 0);
    body += '<div style="display:flex;gap:24px;margin:16px 0;">'
      + '<div><div style="font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--warm-gray);">Slots filled</div><div style="font-family:var(--font-head);font-size:1.25rem;color:var(--steel-anchor);">' + totalFilled + ' / ' + totalSlots + '</div></div>'
      + '<div id="vol-ev-signups-stat-' + ev.id + '"><div style="font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--warm-gray);">Signups</div><div style="font-family:var(--font-head);font-size:1.25rem;color:var(--steel-anchor);">&hellip;</div></div>'
      + '</div>'
      + '<h4 style="font-family:var(--font-head);font-size:.92rem;color:var(--steel-anchor);margin:0 0 8px;">Event roster</h4>'
      + '<div id="vol-ev-roster-' + ev.id + '" style="font-size:.85rem;color:var(--warm-gray);">Loading&hellip;</div>';

  }

  // Admin only: who coordinates this event. Loaded separately so the list of accounts is
  // never part of the events payload every role reads.
  var coordBox = _userRole === 'admin'
    ? '<div class="ev-coord-box" style="margin:4px 0 16px;padding:12px 14px;background:var(--linen);border-radius:10px;">'
      + '<h4 style="font-family:var(--font-head);font-size:.92rem;color:var(--steel-anchor);margin:0 0 4px;">Event coordinators</h4>'
      + '<p style="font-size:.78rem;color:var(--warm-gray);margin:0 0 8px;">People who can edit this event and its shifts and email the volunteers signed up for it, and nothing else in Connect. Create their login in Settings &rarr; Users with the Volunteer role, then tick them here.</p>'
      + '<div id="vol-ev-coords-' + ev.id + '" style="font-size:.85rem;color:var(--warm-gray);">Loading&hellip;</div></div>'
    : '';

  // Directly under the top bar: on an event with many shifts the bottom of the page is a
  // long scroll away, and this is the one control an administrator comes here to find.
  if (useTs && !(ev.roles||[]).length) {
    body += '<h4>Event roster</h4><div id="vol-ev-roster-' + ev.id + '">Loading…</div>';
  }
  detailEl.innerHTML = topBar + coordBox + fields + body;
  if (!useTs || !(ev.roles||[]).length) volLoadEventRoster(ev.id);
  if (coordBox) volLoadCoordinators(ev.id);
  if (useTs) volLoadShiftNames(ev.id);
}

// Names under each shift, so a coordinator can see who is coming to each job without
// cross-referencing the Signups list. Contact details link straight to a call or email.
var _volRosterByRole = {};
function volLoadShiftNames(evId) {
  return api('/admin/api/events/' + evId + '/roster').then(function(d) {
    (d.roster || []).forEach(function(r) {
      _volRosterByRole[r.id] = r.volunteers || [];
      var el = document.getElementById('vol-shift-who-' + r.id);
      if (!el) return;
      var vols = r.volunteers || [];
      if (!vols.length) { el.textContent = 'Nobody signed up yet'; return; }
      el.innerHTML = vols.map(function(v) {
        var bits = [];
        if (v.phone) bits.push('<a href="tel:' + esc(v.phone) + '" onclick="event.stopPropagation()">' + esc(v.phone) + '</a>');
        if (v.email) bits.push('<a href="mailto:' + esc(v.email) + '" onclick="event.stopPropagation()">' + esc(v.email) + '</a>');
        return '<div><strong style="color:var(--color-navy);font-weight:600;">' + esc(v.name) + '</strong>' + (bits.length ? ' &middot; ' + bits.join(' &middot; ') : '') + '</div>';
      }).join('');
    });
  }).catch(function() {});
}

function volLoadCoordinators(evId) {
  api('/admin/api/events/' + evId + '/coordinators').then(function(d) {
    var el = document.getElementById('vol-ev-coords-' + evId);
    if (!el) return;
    var cands = d.candidates || [];
    var assigned = d.assigned || [];
    if (!cands.length) { el.innerHTML = 'No Volunteer-role logins yet.'; return; }
    el.innerHTML = cands.map(function(u) {
      return '<label style="display:flex;align-items:center;gap:8px;padding:3px 0;cursor:pointer;color:var(--charcoal);">'
        + '<input type="checkbox" class="vol-coord-cb" value="' + esc(u.username) + '" style="width:auto;margin:0;"' + (assigned.indexOf(u.username) > -1 ? ' checked' : '') + ' onchange="volSaveCoordinators(' + evId + ')">'
        + esc(u.display_name || u.username) + (u.email ? ' <span style="color:var(--warm-gray);font-size:.78rem;">&middot; ' + esc(u.email) + '</span>' : '')
        + '</label>';
    }).join('') + '<div id="vol-ev-coords-msg-' + evId + '" style="font-size:.75rem;color:var(--warm-gray);margin-top:4px;"></div>';
  }).catch(function() {
    var el = document.getElementById('vol-ev-coords-' + evId);
    if (el) el.innerHTML = '<span style="color:var(--danger);">Could not load coordinators.</span>';
  });
}

function volSaveCoordinators(evId) {
  var box = document.getElementById('vol-ev-coords-' + evId);
  if (!box) return;
  var names = Array.prototype.slice.call(box.querySelectorAll('.vol-coord-cb')).filter(function(cb){ return cb.checked; }).map(function(cb){ return cb.value; });
  var msg = document.getElementById('vol-ev-coords-msg-' + evId);
  api('/admin/api/events/' + evId + '/coordinators', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usernames: names }) })
    .then(function(d) {
      if (msg) msg.textContent = d.ok ? 'Saved.' : ('Error: ' + (d.error || 'not saved'));
    }).catch(function(err) { if (msg) msg.textContent = 'Error: ' + err.message; });
}

// ── Past volunteers: import last year's list, invite them back ────────
var _volPast = null; // { eventId, rows, link, tag }
function volOpenPastModal(evId) {
  var ev = _volEventsCache.find(function(e){ return e.id === evId; });
  if (!ev) return;
  _volPast = { eventId: evId, rows: [] };
  document.getElementById('vol-past-title').textContent = 'Past volunteers · ' + ev.name;
  document.getElementById('vol-past-text').value = '';
  document.getElementById('vol-past-file').value = '';
  document.getElementById('vol-past-label').value = String(new Date().getFullYear() - 1);
  document.getElementById('vol-past-import-msg').textContent = '';
  document.getElementById('vol-past-invite').style.display = 'none';
  openModal('vol-past-modal');
  volLoadPast();
}

function volLoadPast() {
  if (!_volPast) return;
  var listEl = document.getElementById('vol-past-list');
  listEl.innerHTML = 'Loading…';
  api('/admin/api/events/' + _volPast.eventId + '/past-volunteers').then(function(d) {
    if (!d.ok) { listEl.textContent = d.error || 'Could not load the list.'; return; }
    _volPast.rows = d.rows || []; _volPast.link = d.link; _volPast.tag = d.tag;
    var rows = _volPast.rows;
    var inConnect = rows.filter(function(r){ return r.in_connect; }).length;
    var signed = rows.filter(function(r){ return r.signed_up; }).length;
    var invited = rows.filter(function(r){ return r.invited_at; }).length;
    document.getElementById('vol-past-summary').textContent = rows.length
      ? rows.length + ' on the list · ' + inConnect + ' already in Connect (tagged “' + d.tag + '”) · ' + signed + ' signed up this year · ' + invited + ' invited'
      : 'Nobody on the list yet. Import last year’s volunteers below.';
    if (!rows.length) { listEl.innerHTML = ''; return; }
    var pill = function(txt, bg, fg) { return '<span style="font-size:.68rem;font-weight:600;border-radius:99px;padding:1px 8px;background:' + bg + ';color:' + fg + ';white-space:nowrap;">' + txt + '</span>'; };
    listEl.innerHTML = rows.map(function(r) {
      var tags = [];
      if (r.in_connect) tags.push(pill('In Connect', 'rgba(46,126,166,.12)', 'var(--sky-steel)'));
      if (r.signed_up) tags.push(pill('Signed up', 'rgba(39,174,96,.12)', 'var(--success)'));
      else if (r.invited_at) tags.push(pill('Invited ' + esc(String(r.invited_at).slice(5, 10).replace('-', '/')), 'rgba(201,151,58,.15)', '#8a6420'));
      if (!r.email) tags.push(pill('No email', 'rgba(0,0,0,.06)', 'var(--warm-gray)'));
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--linen);">'
        + '<div style="min-width:0;"><div style="font-weight:600;font-size:.85rem;color:var(--charcoal);">' + esc(r.name || r.email) + ' <span style="font-weight:400;font-size:.72rem;color:var(--warm-gray);">' + esc(r.source_label || '') + '</span></div>'
        + '<div style="font-size:.75rem;color:var(--warm-gray);overflow-wrap:anywhere;">' + [r.email, r.phone].filter(Boolean).map(esc).join(' · ') + '</div></div>'
        + '<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;justify-content:flex-end;">' + tags.join('')
        + '<a href="javascript:void(0)" title="Remove from this list" style="color:var(--warm-gray);text-decoration:none;font-size:1rem;padding:0 4px;" onclick="volRemovePast(' + r.id + ')">&times;</a></div>'
        + '</div>';
    }).join('');
  }).catch(function() { listEl.textContent = 'Could not load the list.'; });
}

function volPastFileChosen(input) {
  var f = input.files && input.files[0];
  if (!f) return;
  if (/\.xlsx?$/i.test(f.name)) {
    document.getElementById('vol-past-import-msg').textContent = 'That is an Excel file. In Excel or Google Sheets choose File → Save as / Download → CSV, then pick that file — or copy the rows (with the heading row) and paste them in the box.';
    input.value = '';
    return;
  }
  var reader = new FileReader();
  reader.onload = function() { document.getElementById('vol-past-text').value = String(reader.result || ''); volPastImport(); };
  reader.readAsText(f);
}

function volPastImport() {
  if (!_volPast) return;
  var text = document.getElementById('vol-past-text').value || '';
  var msg = document.getElementById('vol-past-import-msg');
  if (!text.trim()) { msg.textContent = 'Choose a file or paste the list first.'; return; }
  msg.textContent = 'Importing…';
  api('/admin/api/events/' + _volPast.eventId + '/past-volunteers/import', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: text, label: document.getElementById('vol-past-label').value || '' }) })
    .then(function(d) {
      if (!d.ok) { msg.textContent = d.error || 'Import failed.'; return; }
      msg.textContent = 'Read ' + d.read + ' rows: ' + d.added + ' added, ' + d.updated + ' already on the list. '
        + d.in_connect + ' matched people in Connect and were tagged “' + d.tag + '”; ' + d.not_in_connect + ' are not in Connect yet.'
        + (d.skipped ? ' ' + d.skipped + ' rows had no email or phone and were skipped.' : '');
      document.getElementById('vol-past-text').value = '';
      document.getElementById('vol-past-file').value = '';
      volLoadPast();
    }).catch(function(err) { msg.textContent = 'Error: ' + err.message; });
}

function volRemovePast(id) {
  if (!_volPast || !confirm('Remove this person from the past-volunteer list? (Their record in Connect is not changed.)')) return;
  api('/admin/api/events/' + _volPast.eventId + '/past-volunteers/' + id, { method: 'DELETE' }).then(volLoadPast).catch(function(){});
}

function volPastShowInvite() {
  if (!_volPast) return;
  var ev = _volEventsCache.find(function(e){ return e.id === _volPast.eventId; }) || { name: 'our event' };
  var box = document.getElementById('vol-past-invite');
  box.style.display = '';
  document.getElementById('vol-past-inv-subject').value = 'Volunteer with us again at the ' + ev.name;
  document.getElementById('vol-past-inv-body').value = 'Hi {name},\n\nThank you for volunteering at last year’s ' + ev.name + ' — it would not happen without people like you.\n\nVolunteer sign-ups for this year are open. You can see every job and time and pick the ones that work for you here:\n\n{link}\n\nIf you have questions, just reply to this email.\n\nWith gratitude,';
  document.getElementById('vol-past-inv-again').checked = false;
  volPastInvitePreview();
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function volPastInvitePreview() {
  if (!_volPast) return;
  var out = document.getElementById('vol-past-inv-count');
  var btn = document.getElementById('vol-past-inv-send');
  out.textContent = 'Counting…';
  api('/admin/api/events/' + _volPast.eventId + '/past-volunteers/invite', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dry_run: true, include_invited: document.getElementById('vol-past-inv-again').checked }) })
    .then(function(d) {
      if (!d.ok) { out.textContent = d.error || 'Could not count.'; btn.disabled = true; return; }
      _volPast.inviteCount = d.count;
      out.textContent = (d.count ? 'This will email ' + d.count + ' ' + (d.count === 1 ? 'person' : 'people') + '.' : 'Nobody left to invite.')
        + (d.already_signed_up ? ' ' + d.already_signed_up + ' already signed up and will be skipped.' : '')
        + (d.already_invited && !document.getElementById('vol-past-inv-again').checked ? ' ' + d.already_invited + ' already invited and will be skipped.' : '')
        + ' The sign-up link is ' + d.link;
      btn.disabled = !d.count;
    }).catch(function() { out.textContent = 'Could not count.'; });
}

function volPastSendInvite() {
  if (!_volPast) return;
  var subject = (document.getElementById('vol-past-inv-subject').value || '').trim();
  var body = (document.getElementById('vol-past-inv-body').value || '').trim();
  if (!subject || !body) { alert('Please enter a subject and a message.'); return; }
  if (!confirm('Send this invitation to ' + (_volPast.inviteCount || 0) + ' ' + (_volPast.inviteCount === 1 ? 'person' : 'people') + '?')) return;
  var btn = document.getElementById('vol-past-inv-send');
  var out = document.getElementById('vol-past-inv-count');
  btn.disabled = true; out.textContent = 'Sending…';
  api('/admin/api/events/' + _volPast.eventId + '/past-volunteers/invite', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject: subject, body: body, include_invited: document.getElementById('vol-past-inv-again').checked }) })
    .then(function(d) {
      if (!d.ok) { out.textContent = d.error || 'Not sent.'; btn.disabled = false; return; }
      out.textContent = 'Sent to ' + d.sent + (d.failed ? ' — ' + d.failed + ' could not be sent' : '') + '.';
      document.getElementById('vol-past-invite').style.display = 'none';
      volLoadPast();
    }).catch(function(err) { out.textContent = 'Error: ' + err.message; btn.disabled = false; });
}

// ── Email volunteers (whole event, or one shift) ──────────────────────
var _volRemind = null; // { eventId }
function volOpenRemindModal(evId, roleId) {
  var ev = _volEventsCache.find(function(e){ return e.id === evId; });
  if (!ev) return;
  _volRemind = { eventId: evId };
  var sel = document.getElementById('vol-remind-shift');
  sel.innerHTML = '<option value="">Everyone signed up for ' + esc(ev.name) + '</option>'
    + (ev.roles||[]).map(function(r) {
        var when = (r.role_date ? volFormatDayLabel(r.role_date) : '') + (r.start_time ? ' ' + r.start_time : '');
        return '<option value="' + r.id + '"' + (roleId === r.id ? ' selected' : '') + '>' + esc(r.name) + (when ? ' (' + esc(when.trim()) + ')' : '') + '</option>';
      }).join('');
  document.getElementById('vol-remind-subject').value = 'Reminder: ' + ev.name;
  document.getElementById('vol-remind-body').value = 'Hi {name},\n\nThank you for volunteering for ' + ev.name + '! This is a reminder of when you signed up to serve:\n\n{shifts}\n\nIf something has come up and you can no longer make it, just reply to this email.\n\nThank you!';
  document.getElementById('vol-remind-status').textContent = '';
  document.getElementById('vol-remind-send').disabled = false;
  openModal('vol-remind-modal');
  volRemindPreview();
}

function volRemindPreview() {
  if (!_volRemind) return;
  var roleId = document.getElementById('vol-remind-shift').value;
  var countEl = document.getElementById('vol-remind-count');
  countEl.textContent = 'Counting recipients…';
  api('/admin/api/events/' + _volRemind.eventId + '/remind', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dry_run: true, role_id: roleId ? parseInt(roleId, 10) : null }) })
    .then(function(d) {
      if (!d.ok) { countEl.textContent = d.error || 'Could not count recipients.'; return; }
      _volRemind.count = d.count;
      countEl.textContent = d.count ? ('This will email ' + d.count + ' ' + (d.count === 1 ? 'person' : 'people') + ': ' + d.names.slice(0, 8).join(', ') + (d.count > 8 ? ', and ' + (d.count - 8) + ' more' : '') + '.')
        : 'Nobody with an email address is signed up for this yet.';
      document.getElementById('vol-remind-send').disabled = !d.count;
    }).catch(function() { countEl.textContent = 'Could not count recipients.'; });
}

function volSendRemind() {
  if (!_volRemind) return;
  var roleId = document.getElementById('vol-remind-shift').value;
  var subject = (document.getElementById('vol-remind-subject').value || '').trim();
  var body = (document.getElementById('vol-remind-body').value || '').trim();
  if (!subject || !body) { alert('Please enter a subject and a message.'); return; }
  if (!confirm('Send this email to ' + (_volRemind.count || 0) + ' ' + ((_volRemind.count === 1) ? 'person' : 'people') + '?')) return;
  var btn = document.getElementById('vol-remind-send');
  var status = document.getElementById('vol-remind-status');
  btn.disabled = true; status.textContent = 'Sending…';
  api('/admin/api/events/' + _volRemind.eventId + '/remind', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject: subject, body: body, role_id: roleId ? parseInt(roleId, 10) : null }) })
    .then(function(d) {
      if (!d.ok) { status.textContent = d.error || 'Not sent.'; btn.disabled = false; return; }
      status.textContent = 'Sent to ' + d.sent + (d.failed ? ' — ' + d.failed + ' could not be sent' : '') + '.';
      setTimeout(function(){ closeModal('vol-remind-modal'); }, 1400);
    }).catch(function(err) { status.textContent = 'Error: ' + err.message; btn.disabled = false; });
}

function volPartySize(s) {
  var match = /^Number attending: ([1-9]\d{0,2})$/m.exec(s.notes || '');
  return match ? Number(match[1]) : 0;
}

function volLoadEventRoster(evId) {
  return api('/admin/api/signups?event_id=' + evId).then(function(d) {
    var rows = (d.signups||[]).filter(function(s){ return s.event_id === evId; });
    var el = document.getElementById('vol-ev-roster-' + evId);
    var statEl = document.getElementById('vol-ev-signups-stat-' + evId);
    if (statEl) statEl.querySelector('div:last-child').textContent = rows.length;
    if (!el) return;
    if (!rows.length) { el.innerHTML = '<div style="padding:10px 0;color:var(--warm-gray);">No signups yet.</div>'; return; }
    var guests = rows.filter(function(s){ return volPartySize(s) && s.status !== 'declined'; });
    var total = guests.reduce(function(sum,s){ return sum + volPartySize(s); },0);
    var summary = rows.some(volPartySize) ? '<p><strong>' + total + ' attending</strong> · ' +
      guests.length + ' active website signups</p>' : '';
    el.innerHTML = summary + rows.map(function(s) {
      var roles = []; try { roles = JSON.parse(s.roles || '[]'); } catch {}
      var status = s.status || 'new';
      var statusSelect = '<select class="status-pill status-' + status + '" onchange="volSetSignupStatus(' + s.id + ',this.value,' + evId + ') ">'
        + Object.keys(VOL_STATUS_LABELS).map(function(st) { return '<option value="' + st + '"' + (st===status?' selected':'') + '>' + VOL_STATUS_LABELS[st] + '</option>'; }).join('')
        + '</select>';
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--linen);">'
        + '<div><div style="font-weight:600;color:var(--charcoal);">' + esc(s.name) + '</div>'
        + '<div style="font-size:.78rem;color:var(--warm-gray);">' + (volPartySize(s) ? 'Party of ' + volPartySize(s) : roles.length ? esc(roles.join(', ')) : 'No role specified') + (s.phone ? ' &middot; ' + esc(s.phone) : '') + (s.email ? ' &middot; ' + esc(s.email) : '') + '</div></div>'
        + statusSelect
        + '</div>';
    }).join('');
  }).catch(function(){
    var el = document.getElementById('vol-ev-roster-' + evId);
    if (el) el.textContent = 'Could not load this roster. Reopen the event to retry.';
  });
}

function volFormatDayLabel(dateStr) {
  var days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  var months = ['','January','February','March','April','May','June','July','August','September','October','November','December'];
  var p = dateStr.split('-');
  var d = new Date(parseInt(p[0],10),parseInt(p[1],10)-1,parseInt(p[2],10));
  return days[d.getDay()] + ', ' + months[parseInt(p[1],10)] + ' ' + parseInt(p[2],10);
}

// ── Add/Edit shift modal ────────────────────────────────────────────
function volOpenShiftModal(evId, dayDate, roleId) {
  var ev = _volEventsCache.find(function(e){ return e.id === evId; });
  if (!ev) return;
  var role = roleId ? (ev.roles||[]).find(function(r){ return r.id === roleId; }) : null;
  _volEditingShift = { eventId: evId, roleId: roleId, dayDate: dayDate };

  document.getElementById('vol-shift-modal-title').textContent = role ? 'Edit shift' : 'Add shift';
  document.getElementById('vol-shift-day-label').textContent = dayDate ? volFormatDayLabel(dayDate) : (role && role.role_date ? volFormatDayLabel(role.role_date) : 'New day');
  document.getElementById('vol-shift-name').value = role ? role.name : '';
  document.getElementById('vol-shift-desc').value = role ? (role.description||'') : '';
  document.getElementById('vol-shift-date').value = role ? (role.role_date||'') : (dayDate || '');
  document.getElementById('vol-shift-start').value = volToTimeInput(role ? (role.start_time||'') : '');
  document.getElementById('vol-shift-end').value = volToTimeInput(role ? (role.end_time||'') : '');
  document.getElementById('vol-shift-slots').value = role ? (role.slots||0) : 0;
  document.getElementById('vol-shift-lead').value = role ? (role.lead||'') : '';
  document.getElementById('vol-shift-filled-hint').textContent = role
    ? ((role.filled_count||0) + ' of ' + (role.slots||0) + ' filled · safe to change spot count any time')
    : 'New shift · starts with 0 filled';
  document.getElementById('vol-shift-delete').style.display = role ? '' : 'none';
  document.getElementById('vol-shift-people-wrap').style.display = role ? '' : 'none';
  volShiftAddReset();
  if (role) volRenderShiftPeople();
  openModal('vol-shift-modal');
}

// ── People on a shift (inside the shift modal) ──────────────────────
// Adds and removals save immediately through /admin/api/events/:id/roles/:rid/people,
// then the roster reloads so the counts and the names under each shift stay true.
var _volShiftSearchSeq = 0;
var _volShiftSearchTimer = null;
var _volShiftMatches = [];
var _volShiftPick = -1;

function volRenderShiftPeople() {
  var s = _volEditingShift;
  var el = document.getElementById('vol-shift-people');
  if (!s || !s.roleId || !el) return;
  var vols = _volRosterByRole[s.roleId] || [];
  if (!vols.length) { el.innerHTML = '<div style="color:var(--ev-muted);">Nobody on this shift yet.</div>'; return; }
  el.innerHTML = vols.map(function(v) {
    var bits = [v.phone, v.email].filter(Boolean).map(esc).join(' &middot; ');
    return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid var(--ev-border);">'
      + '<span><strong style="font-weight:600;color:var(--color-navy);">' + esc(v.name) + '</strong>' + (bits ? ' <span style="color:var(--ev-muted);font-size:.76rem;">' + bits + '</span>' : '') + '</span>'
      + (v.id ? '<button type="button" class="ev-btn-secondary" style="padding:2px 9px;font-size:.78rem;" title="Take off this shift" aria-label="Take ' + esc(v.name) + ' off this shift" onclick="volRemoveFromShift(' + v.id + ')">&times;</button>' : '')
      + '</div>';
  }).join('');
}

function volShiftAddReset() {
  _volShiftMatches = []; _volShiftPick = -1;
  ['vol-shift-add-name', 'vol-shift-add-email', 'vol-shift-add-phone'].forEach(function(id) { var el = document.getElementById(id); if (el) el.value = ''; });
  var r = document.getElementById('vol-shift-add-results'); if (r) r.innerHTML = '';
  var x = document.getElementById('vol-shift-add-extra'); if (x) x.style.display = 'none';
}

function volShiftPersonSearch() {
  var q = (document.getElementById('vol-shift-add-name').value || '').trim();
  var extra = document.getElementById('vol-shift-add-extra');
  if (extra) extra.style.display = q ? 'grid' : 'none';
  clearTimeout(_volShiftSearchTimer);
  if (q.length < 2) { _volShiftMatches = []; volRenderShiftMatches(q); return; }
  _volShiftSearchTimer = setTimeout(function() {
    var s = _volEditingShift; if (!s) return;
    var mine = ++_volShiftSearchSeq;
    api('/admin/api/events/' + s.eventId + '/people?q=' + encodeURIComponent(q)).then(function(d) {
      if (mine !== _volShiftSearchSeq) return;
      _volShiftMatches = d.people || []; _volShiftPick = -1;
      volRenderShiftMatches(q);
    }).catch(function() { if (mine === _volShiftSearchSeq) { _volShiftMatches = []; volRenderShiftMatches(q); } });
  }, 220);
}

function volRenderShiftMatches(q) {
  var el = document.getElementById('vol-shift-add-results');
  if (!el) return;
  if (!q) { el.innerHTML = ''; return; }
  var rows = _volShiftMatches.map(function(p, i) {
    var bits = [p.email, p.phone].filter(Boolean).map(esc).join(' &middot; ');
    return '<div class="ev-pick' + (i === _volShiftPick ? ' is-on' : '') + '" onmousedown="event.preventDefault();volAddToShift(' + i + ')">'
      + '<strong>' + esc(p.name) + '</strong>' + (bits ? '<span>' + bits + '</span>' : '') + '</div>';
  });
  // Always offer the name exactly as typed, for someone who is not in the directory.
  rows.push('<div class="ev-pick ev-pick-typed' + (_volShiftPick === _volShiftMatches.length ? ' is-on' : '') + '" onmousedown="event.preventDefault();volAddToShift(-1)">'
    + '<strong>Add &ldquo;' + esc(q) + '&rdquo;</strong><span>not in the directory &mdash; add email or phone below if you have them</span></div>');
  el.innerHTML = '<div class="ev-pick-list">' + rows.join('') + '</div>';
}

function volShiftPersonKey(e) {
  var n = _volShiftMatches.length + 1;
  var q = (document.getElementById('vol-shift-add-name').value || '').trim();
  if (!q) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); _volShiftPick = (_volShiftPick + 1) % n; volRenderShiftMatches(q); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); _volShiftPick = (_volShiftPick - 1 + n) % n; volRenderShiftMatches(q); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    volAddToShift(_volShiftPick >= 0 && _volShiftPick < _volShiftMatches.length ? _volShiftPick : -1);
  }
}

function volAddToShift(i) {
  var s = _volEditingShift; if (!s || !s.roleId) return;
  var body;
  if (i >= 0 && _volShiftMatches[i]) {
    var p = _volShiftMatches[i];
    body = { name: p.name, email: p.email || '', phone: p.phone || '', person_id: p.id };
  } else {
    body = {
      name: (document.getElementById('vol-shift-add-name').value || '').trim(),
      email: (document.getElementById('vol-shift-add-email').value || '').trim(),
      phone: (document.getElementById('vol-shift-add-phone').value || '').trim(),
    };
  }
  if (!body.name) return;
  api('/admin/api/events/' + s.eventId + '/roles/' + s.roleId + '/people', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(function(d) {
      if (!d.ok) { alert(d.error || 'Could not add them.'); return; }
      if (d.already) alert(body.name + ' is already on this shift.');
      else if (d.over) alert(body.name + ' is added. This shift now has more people than spots.');
      volShiftAddReset();
      volRefreshAfterPeopleChange(s.eventId);
    }).catch(function(err) { alert((err && err.message) || 'Network error.'); });
}

function volRemoveFromShift(signupId) {
  var s = _volEditingShift; if (!s || !s.roleId) return;
  var v = (_volRosterByRole[s.roleId] || []).find(function(x) { return x.id === signupId; });
  if (!confirm('Take ' + (v ? v.name : 'this person') + ' off this shift? They are not emailed.')) return;
  api('/admin/api/events/' + s.eventId + '/roles/' + s.roleId + '/people/' + signupId, { method: 'DELETE' })
    .then(function(d) {
      if (!d.ok) { alert(d.error || 'Could not remove them.'); return; }
      volRefreshAfterPeopleChange(s.eventId);
    }).catch(function(err) { alert((err && err.message) || 'Network error.'); });
}

function volRefreshAfterPeopleChange(evId) {
  // Reload the whole event (counts, names under each row), then redraw the modal's list.
  api('/admin/api/events').then(function(data) {
    _volEventsCache = data.events || [];
    volRenderEventsList();
    volRenderEventDetail();
    return volLoadShiftNames(evId);
  }).then(function() { volRenderShiftPeople(); }).catch(function() {});
}

// ── Arranging shifts ────────────────────────────────────────────────
// Minutes past midnight for a stored '9:00 AM'; untimed sorts last.
function volClockMins(t) {
  var m = String(t || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([AaPp])\.?[Mm]?\.?$/);
  if (!m) return 100000;
  var h = parseInt(m[1], 10) % 12; if (/[Pp]/.test(m[3])) h += 12;
  return h * 60 + (m[2] ? parseInt(m[2], 10) : 0);
}

function volSaveShiftOrder(evId, groups) {
  var ids = [];
  groups.forEach(function(g) { g.roles.forEach(function(r) { ids.push(r.id); }); });
  return api('/admin/api/events/' + evId + '/roles-order', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role_ids: ids }) })
    .then(function(d) { if (!d.ok) { alert(d.error || 'Could not save the order.'); return; } volLoadEvents(evId); })
    .catch(function(err) { alert((err && err.message) || 'Network error.'); });
}

// One day's shifts in start-time order (then end time, then name); other days untouched.
function volSortDayByTime(evId, dayDate) {
  var ev = _volEventsCache.find(function(e) { return e.id === evId; });
  if (!ev) return;
  var groups = volEventDayGroups(ev);
  groups.forEach(function(g) {
    if ((g.date || '') !== (dayDate || '')) return;
    g.roles.sort(function(a, b) {
      return (volClockMins(a.start_time) - volClockMins(b.start_time))
        || (volClockMins(a.end_time) - volClockMins(b.end_time))
        || String(a.name).localeCompare(String(b.name));
    });
  });
  volSaveShiftOrder(evId, groups);
}

// Swaps a shift with its neighbour on the same day, then saves the whole event's order.
function volMoveShift(evId, roleId, dir) {
  var ev = _volEventsCache.find(function(e) { return e.id === evId; });
  if (!ev) return;
  var groups = volEventDayGroups(ev);
  groups.forEach(function(g) {
    var i = g.roles.findIndex(function(r) { return r.id === roleId; });
    var j = i + dir;
    if (i < 0 || j < 0 || j >= g.roles.length) return;
    var t = g.roles[i]; g.roles[i] = g.roles[j]; g.roles[j] = t;
  });
  volSaveShiftOrder(evId, groups);
}

// ── Roster report: print it, or download it as a spreadsheet ────────
// Built from the same /roster the screen reads, in the order the shifts are arranged.
function volRosterRows(d) {
  var rows = [];
  (d.roster || []).forEach(function(r) {
    var when = (r.start_time ? r.start_time + (r.end_time ? ' - ' + r.end_time : '') : '');
    var day = r.role_date ? volFormatDayLabel(r.role_date) : '';
    var vols = r.volunteers || [];
    if (!vols.length && !(r.slots > 0)) rows.push([day, when, r.name, r.lead || '', '0 of 0', '', '', '', '']);
    vols.forEach(function(v) {
      rows.push([day, when, r.name, r.lead || '', vols.length + ' of ' + (r.slots || 0), v.name, v.phone || '', v.email || '', VOL_STATUS_LABELS[v.status] || v.status || '']);
    });
    for (var k = vols.length; k < (r.slots || 0); k++) rows.push([day, when, r.name, r.lead || '', vols.length + ' of ' + (r.slots || 0), '(open spot)', '', '', '']);
  });
  return rows;
}

async function volRosterExport(evId) {
  var d = await api('/admin/api/events/' + evId + '/roster');
  if ((d.roster || []).length) return d;
  var signups = await api('/admin/api/signups?event_id=' + evId);
  d.parties = (signups.signups || []).filter(function(s){
    return s.event_id === evId && volPartySize(s) && s.status !== 'declined';
  });
  return d;
}

function volDownloadRoster(evId) {
  volRosterExport(evId).then(function(d) {
    var head = ['Day', 'Time', 'Shift', 'Lead', 'Filled', 'Volunteer', 'Phone', 'Email', 'Status'];
    // csvRow (js-core) is the app's one CSV escaper, formula guard included.
    var rows = [head].concat(volRosterRows(d));
    if (d.parties && d.parties.length) {
      rows = [['Name', 'Attending', 'Phone', 'Email']].concat(d.parties.map(function(s){
        return [s.name, volPartySize(s), s.phone, s.email];
      }));
    }
    var csv = rows.map(csvRow).join('\r\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = String((d.event && d.event.name) || 'event').replace(/[^A-Za-z0-9]+/g, '-') + '-roster.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function() { URL.revokeObjectURL(a.href); }, 2000);
  }).catch(function(err) { alert((err && err.message) || 'Could not load the roster.'); });
}

function volPrintRoster(evId) {
  // Opened before the fetch so a pop-up blocker treats it as the click it is.
  var w = window.open('', '_blank');
  if (!w) { alert('Please allow pop-ups for Connect to print the roster.'); return; }
  w.document.write('<p style="font-family:sans-serif">Loading roster&hellip;</p>');
  volRosterExport(evId).then(function(d) {
    var ev = d.event || {};
    var out = [], lastDay = null;
    if (d.parties && d.parties.length) {
      var total = d.parties.reduce(function(sum,s){return sum + volPartySize(s);},0);
      out.push('<h2>' + total + ' attending</h2><table>' + d.parties.map(function(s){
        return '<tr><td>' + esc(s.name) + ' · Party of ' + volPartySize(s) + '</td><td>' +
          esc(s.phone || '') + '</td><td>' + esc(s.email || '') + '</td></tr>';
      }).join('') + '</table>');
    }
    (d.roster || []).forEach(function(r) {
      var day = r.role_date ? volFormatDayLabel(r.role_date) : 'No date set';
      if (day !== lastDay) { out.push('<h2>' + esc(day) + '</h2>'); lastDay = day; }
      var vols = r.volunteers || [];
      var when = r.start_time ? esc(r.start_time) + (r.end_time ? '&ndash;' + esc(r.end_time) : '') : '';
      out.push('<div class="shift"><div class="sh"><b>' + esc(r.name) + '</b><span>' + when + (r.lead ? ' &middot; Lead: ' + esc(r.lead) : '') + ' &middot; ' + vols.length + ' of ' + (r.slots || 0) + '</span></div>'
        + '<table>' + vols.map(function(v) {
            return '<tr><td>' + esc(v.name) + '</td><td>' + esc(v.phone || '') + '</td><td>' + esc(v.email || '') + '</td></tr>';
          }).join('')
        + (function() { var x = ''; for (var k = vols.length; k < (r.slots || 0); k++) x += '<tr class="open"><td>Open</td><td></td><td></td></tr>'; return x; })()
        + '</table></div>');
    });
    w.document.open();
    w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(ev.name || 'Roster') + ' — roster</title><style>'
      + 'body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:24px;}h1{font-size:20px;margin:0 0 4px;}p.sub{color:#555;font-size:12px;margin:0 0 12px;}'
      + 'h2{font-size:15px;margin:18px 0 6px;border-bottom:2px solid #1E2D4A;padding-bottom:3px;}'
      + '.shift{break-inside:avoid;margin:0 0 10px;}.sh{display:flex;justify-content:space-between;gap:12px;font-size:13px;background:#F1EEE8;padding:5px 8px;}'
      + '.sh span{color:#444;font-size:12px;}table{width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed;}td{border-bottom:1px solid #ddd;padding:4px 8px;overflow-wrap:anywhere;}'
      + 'td:nth-child(1){width:38%;}td:nth-child(2){width:22%;}'
      + 'tr.open td{color:#999;font-style:italic;}button{margin:0 0 12px;}@media print{button{display:none;}body{margin:0;}}'
      + '</style></head><body><button onclick="window.print()">Print</button><h1>' + esc(ev.name || 'Roster') + '</h1>'
      + '<p class="sub">Printed ' + esc(new Date().toLocaleDateString()) + '. Contact details are for this event only.</p>'
      + (out.join('') || '<p>No active signups or shifts yet.</p>') + '</body></html>');
    w.document.close();
  }).catch(function(err) { w.close(); alert((err && err.message) || 'Could not load the roster.'); });
}

function volSaveShift() {
  var s = _volEditingShift;
  if (!s) return;
  var body = {
    name: (document.getElementById('vol-shift-name').value || '').trim(),
    description: document.getElementById('vol-shift-desc').value || '',
    role_date: document.getElementById('vol-shift-date').value || '',
    start_time: volFromTimeInput(document.getElementById('vol-shift-start').value || ''),
    end_time: volFromTimeInput(document.getElementById('vol-shift-end').value || ''),
    slots: parseInt(document.getElementById('vol-shift-slots').value || '0', 10) || 0,
    // Blank is a real answer, and stays blank. Nobody is guessed at from the sign-up
    // list -- a lead is usually a committee member running the job rather than one of
    // the people occupying its spots, so an empty box means "nobody named yet", which
    // the Christmas Market admin over on the website prints as Unassigned.
    lead: (document.getElementById('vol-shift-lead').value || '').trim(),
  };
  if (!body.name) { alert('Please enter a shift name.'); return; }
  var url = '/admin/api/events/' + s.eventId + '/roles' + (s.roleId ? '/' + s.roleId : '');
  api(url, { method: s.roleId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(function(d) {
      if (!d.ok) { alert(d.error || 'Save failed.'); return; }
      closeModal('vol-shift-modal');
      volLoadEvents(s.eventId);
    }).catch(function(){ alert('Network error saving shift.'); });
}

function volDeleteShift() {
  var s = _volEditingShift;
  if (!s || !s.roleId) return;
  if (!confirm('Delete this shift?')) return;
  api('/admin/api/events/' + s.eventId + '/roles/' + s.roleId, { method: 'DELETE' })
    .then(function() { closeModal('vol-shift-modal'); volLoadEvents(s.eventId); }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

function volToTimeInput(str) {
  if (!str) return '';
  var m = str.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return str;
  var h = parseInt(m[1],10), min = m[2], ampm = m[3].toUpperCase();
  if (ampm === 'AM') { if (h === 12) h = 0; } else { if (h !== 12) h += 12; }
  return (h < 10 ? '0' : '') + h + ':' + min;
}
function volFromTimeInput(str) {
  if (!str) return '';
  var parts = str.split(':'); if (parts.length < 2) return str;
  var h = parseInt(parts[0],10), min = parts[1];
  var ampm = h >= 12 ? 'PM' : 'AM';
  if (h > 12) h -= 12; if (h === 0) h = 12;
  return h + ':' + min + ' ' + ampm;
}

function volCopyEventLink(btnEl, url) {
  var full = 'https://' + url;
  var done = function() {
    var orig = btnEl.textContent;
    btnEl.textContent = 'Copied!';
    setTimeout(function(){ btnEl.textContent = orig; }, 1500);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(full).then(done).catch(function(){ prompt('Copy this link:', full); });
  } else {
    prompt('Copy this link:', full);
  }
}

function volSaveEvent(evId) {
  var ev = _volEventsCache.find(function(e){ return e.id === evId; }) || {};
  var name = (document.getElementById('vol-ev-name')||{}).value || '';
  var date = (document.getElementById('vol-ev-date')||{}).value || '';
  var desc = (document.getElementById('vol-ev-desc')||{}).value || '';
  var slug = (document.getElementById('vol-ev-slug')||{}).value || '';
  var tsEl = document.getElementById('vol-ev-ts');
  var useTimeSlots = tsEl ? (tsEl.checked?1:0) : 1;
  api('/admin/api/events/' + evId, {
    method:'PUT', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:name,event_date:date,description:desc,slug:slug,hidden:ev.hidden?1:0,sort_order:ev.sort_order||0,use_time_slots:useTimeSlots})
  }).then(function(d) {
    if (!d.ok) { alert('Save failed: ' + (d.error || 'Unknown error')); return; }
    volLoadEvents(evId);
  }).catch(function(e){alert('Save error: '+e);});
}

function volToggleEventVisibility(evId, hidden) {
  var ev = _volEventsCache.find(function(e){ return e.id === evId; }) || {};
  var name = (document.getElementById('vol-ev-name')||{}).value || ev.name || '';
  var date = (document.getElementById('vol-ev-date')||{}).value || ev.event_date || '';
  var desc = (document.getElementById('vol-ev-desc')||{}).value || ev.description || '';
  var slug = (document.getElementById('vol-ev-slug')||{}).value || ev.slug || '';
  var tsEl = document.getElementById('vol-ev-ts');
  var useTimeSlots = tsEl ? (tsEl.checked?1:0) : 1;
  api('/admin/api/events/' + evId, {
    method:'PUT', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:name,event_date:date,description:desc,slug:slug,hidden:hidden,sort_order:ev.sort_order||0,use_time_slots:useTimeSlots})
  }).then(function(d) {
    if (!d.ok) { alert('Error: ' + (d.error || 'Unknown error')); return; }
    volLoadEvents(evId);
  }).catch(function(e){alert('Error: '+e);});
}

function volDeleteEvent(evId) {
  if (!confirm('Delete this event and all its roles? This cannot be undone.')) return;
  api('/admin/api/events/' + evId, {method:'DELETE'})
    .then(function(){volLoadEvents();}).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

function volShowAddEventForm() {
  var f = document.getElementById('vol-add-event-form');
  if (f) f.style.display = f.style.display === 'none' ? '' : 'none';
}

function volSaveNewEvent() {
  var nameEl = document.getElementById('vol-new-ev-name');
  var name = nameEl ? nameEl.value.trim() : '';
  if (!name) { alert('Please enter an event name.'); return; }
  var date = (document.getElementById('vol-new-ev-date')||{}).value || '';
  var desc = (document.getElementById('vol-new-ev-desc')||{}).value || '';
  var tsEl = document.getElementById('vol-new-ev-time-slots');
  var useTimeSlots = tsEl ? (tsEl.checked?1:0) : 1;
  api('/admin/api/events', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:name,event_date:date,description:desc,use_time_slots:useTimeSlots})
  }).then(function(d){
    ['vol-new-ev-name','vol-new-ev-date','vol-new-ev-desc'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
    if (tsEl) tsEl.checked = true;
    document.getElementById('vol-add-event-form').style.display = 'none';
    volLoadEvents(d.id);
  }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

function volSaveRole(evId, roleId) {
  var name  = (document.getElementById('vol-role-name-'  + roleId)||{}).value||'';
  var desc  = (document.getElementById('vol-role-desc-'  + roleId)||{}).value||'';
  var slots = parseInt((document.getElementById('vol-role-slots-' + roleId)||{}).value||'0',10);
  var row = document.getElementById('vol-role-row-' + roleId);
  var saveBtn = row ? row.querySelector('.btn-secondary') : null;
  if (saveBtn) { saveBtn.disabled=true; saveBtn.textContent='Saving…'; }
  api('/admin/api/events/' + evId + '/roles/' + roleId, {
    method:'PUT', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:name,description:desc,slots:slots})
  }).then(function(d) {
    if (!d.ok) { alert('Error saving role.'); if (saveBtn){saveBtn.disabled=false;saveBtn.textContent='Save';} return; }
    if (saveBtn) { saveBtn.textContent='Saved!'; saveBtn.style.background='var(--teal)'; saveBtn.style.color='#fff'; setTimeout(function(){saveBtn.disabled=false;saveBtn.textContent='Save';saveBtn.style.background='';saveBtn.style.color='';},1500); }
  }).catch(function(){alert('Network error saving role.');if(saveBtn){saveBtn.disabled=false;saveBtn.textContent='Save';}});
}

function volDeleteRole(evId, roleId) {
  if (!confirm('Delete this role?')) return;
  api('/admin/api/events/' + evId + '/roles/' + roleId, {method:'DELETE'})
    .then(function(){volLoadEvents(evId);}).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}

function volAddRole(evId) {
  var name  = (document.getElementById('vol-new-role-name-' +evId)||{}).value||'';
  var desc  = (document.getElementById('vol-new-role-desc-' +evId)||{}).value||'';
  var slots = parseInt((document.getElementById('vol-new-role-slots-'+evId)||{}).value||'0',10);
  if (!name.trim()) { alert('Please enter a role name.'); return; }
  api('/admin/api/events/' + evId + '/roles', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:name,description:desc,slots:slots})
  }).then(function(d){
    if (!d.ok){alert('Add role failed: ' + (d.error||'Unknown error'));return;}
    volLoadEvents(evId);
  }).catch(function(e){alert('Error: '+e);});
}

// ── MINISTRY ROLES (master-detail: searchable list + side edit panel) ──
var _volMRolesCache = [];
var _volActiveMRoleId = null; // number = editing that role, 'new' = blank add form, null = nothing selected
var _volMRoleSearch = '';
var _volMRoleCollapsed = {}; // ministry key -> true if that group's roles are collapsed
var MR_MINISTRY_LABELS = {worship:'Worship',education:'Christian Ed',acceptance:'Acceptance',outreach:'Outreach',general:'General'};

function volToggleMRoleGroup(key) {
  _volMRoleCollapsed[key] = !_volMRoleCollapsed[key];
  volRenderMRolesList();
}

function volLoadMinistryRoles() {
  api('/admin/api/ministry-roles?ministry=')
    .then(function(d) {
      _volMRolesCache = d.roles || [];
      if (_volActiveMRoleId !== 'new' && !_volMRolesCache.some(function(r){ return r.id === _volActiveMRoleId; })) {
        _volActiveMRoleId = _volMRolesCache.length ? _volMRolesCache[0].id : null;
      }
      volRenderMRolesList();
      volRenderMRoleDetail();
    })
    .catch(function() {
      var listEl = document.getElementById('vol-mroles-list');
      if (listEl) listEl.innerHTML = '<span style="color:var(--danger);">Error loading roles.</span>';
    });
}

function volFilterMRoles(q) {
  _volMRoleSearch = q || '';
  volRenderMRolesList();
}

function volRenderMRolesList() {
  var listEl = document.getElementById('vol-mroles-list');
  var countEl = document.getElementById('vol-mroles-count');
  if (!listEl) return;
  var q = _volMRoleSearch.trim().toLowerCase();
  var roles = _volMRolesCache.filter(function(r) {
    if (!q) return true;
    return (r.name||'').toLowerCase().indexOf(q) !== -1 || (MR_MINISTRY_LABELS[r.ministry]||r.ministry||'').toLowerCase().indexOf(q) !== -1;
  });
  if (countEl) countEl.textContent = _volMRolesCache.length;
  if (!roles.length) {
    listEl.innerHTML = '<div style="padding:14px 10px;text-align:center;color:var(--warm-gray);font-size:.85rem;">' + (_volMRolesCache.length ? 'No roles match your search.' : 'No roles yet — click "Add role" to create one.') + '</div>';
    return;
  }
  // Group by ministry (Worship, Christian Ed, Acceptance, Outreach, ...) so the list reads as
  // categorized sections instead of one flat run of roles.
  var order = Object.keys(MR_MINISTRY_LABELS);
  var groups = {};
  roles.forEach(function(r) {
    var key = r.ministry || '';
    if (!groups[key]) groups[key] = [];
    groups[key].push(r);
  });
  var orderedKeys = order.filter(function(k) { return groups[k]; })
    .concat(Object.keys(groups).filter(function(k) { return order.indexOf(k) === -1; }));
  // While searching, always show matches expanded regardless of collapsed state.
  listEl.innerHTML = orderedKeys.map(function(key) {
    var label = MR_MINISTRY_LABELS[key] || key || 'Other';
    var collapsed = !q && !!_volMRoleCollapsed[key];
    var hasActive = collapsed && groups[key].some(function(r){ return r.id === _volActiveMRoleId; });
    return '<div class="ev-list-group-hdr' + (collapsed ? ' collapsed' : '') + '" onclick="volToggleMRoleGroup(' + jsAttr(key) + ')" title="' + (hasActive ? 'Contains the selected role' : '') + '">'
      + '<span class="ev-list-group-chevron">&#9662;</span>' + esc(label)
      + (hasActive ? '<span class="ev-list-group-active-dot" aria-label="Contains the selected role"></span>' : '') + '</div>'
      + (collapsed ? '' : groups[key].map(function(r) {
          return '<div class="ev-list-row' + (r.id===_volActiveMRoleId?' active':'') + '" onclick="volSelectMRole(' + r.id + ')">'
            + '<div class="ev-list-name">' + esc(r.name) + '</div>'
            + '<div class="ev-list-meta">' + (r.active ? 'Open' : 'Hidden') + '</div>'
            + '</div>';
        }).join(''));
  }).join('');
}

function volNewMinistryRole() {
  _volActiveMRoleId = 'new';
  volRenderMRolesList();
  volRenderMRoleDetail();
}

function volSelectMRole(id) {
  _volActiveMRoleId = id;
  volRenderMRolesList();
  volRenderMRoleDetail();
}

function volRenderMRoleDetail() {
  var detailEl = document.getElementById('vol-mrole-detail');
  if (!detailEl) return;
  if (_volActiveMRoleId === null) { detailEl.innerHTML = '<div style="padding:20px 10px;text-align:center;color:var(--warm-gray);font-size:.85rem;">Select a role, or add a new one.</div>'; return; }
  var isNew = _volActiveMRoleId === 'new';
  var role = isNew ? { name:'', ministry:'worship', description:'', commitment:'', training:'', active:1 } : _volMRolesCache.find(function(r){ return r.id === _volActiveMRoleId; });
  if (!role) { detailEl.innerHTML = ''; return; }
  var ministryOptions = Object.keys(MR_MINISTRY_LABELS).map(function(k) {
    return '<option value="' + k + '"' + (role.ministry===k?' selected':'') + '>' + MR_MINISTRY_LABELS[k] + '</option>';
  }).join('');

  detailEl.innerHTML = '<div class="ev-detail-topbar">'
    + '<span class="' + (role.active ? 'ev-badge-open' : 'ev-badge-hidden') + '">' + (role.active ? 'Open on site' : 'Hidden') + '</span>'
    + (isNew ? '' : '<a href="javascript:void(0)" class="ev-delete-link" onclick="volDeleteMinistryRole(' + role.id + ')">Delete role</a>')
    + '</div>'
    + '<div class="ev-fields">'
    + '<div><label>Role name</label><input type="text" id="vol-mrole-name" value="' + esc(role.name) + '" placeholder="e.g. Sunday Worship Care"></div>'
    + '<div><label>Ministry</label><select id="vol-mrole-ministry-sel" style="max-width:220px;">' + ministryOptions + '</select></div>'
    + '<div><label>Description</label><textarea id="vol-mrole-desc" placeholder="Brief description of this role…">' + esc(role.description||'') + '</textarea></div>'
    + '<div><label>Commitment / schedule</label><input type="text" id="vol-mrole-commitment" value="' + esc(role.commitment||'') + '" placeholder="e.g. Weekly, Thursday rehearsal"></div>'
    + '<div><label>Training</label><input type="text" id="vol-mrole-training" value="' + esc(role.training||'') + '" placeholder="e.g. 15-minute walk-through"></div>'
    + '<label class="toggle-switch ev-toggle-row"><input type="checkbox" id="vol-mrole-active"' + (role.active?' checked':'') + '><span class="toggle-track"></span><span style="font-size:.78rem;font-weight:600;color:#1E2D4A;">Visible on the volunteer site</span></label>'
    + '<div style="display:flex;gap:10px;margin-top:2px;">'
    + '<button class="ev-btn-primary" onclick="volSaveMinistryRole()">' + (isNew ? 'Save role' : 'Save changes') + '</button>'
    + (isNew ? '<button class="ev-btn-secondary" onclick="volSelectMRole(' + (_volMRolesCache[0] ? _volMRolesCache[0].id : 'null') + ')">Cancel</button>' : '')
    + '</div></div>';
}

function volSaveMinistryRole() {
  var isNew = _volActiveMRoleId === 'new';
  var name = ((document.getElementById('vol-mrole-name')||{}).value || '').trim();
  if (!name) { alert('Role name is required.'); return; }
  var ministry = (document.getElementById('vol-mrole-ministry-sel')||{}).value || 'worship';
  var desc = (document.getElementById('vol-mrole-desc')||{}).value || '';
  var commitment = (document.getElementById('vol-mrole-commitment')||{}).value || '';
  var training = (document.getElementById('vol-mrole-training')||{}).value || '';
  var active = (document.getElementById('vol-mrole-active')||{}).checked !== false;
  var method = isNew ? 'POST' : 'PUT';
  var url = '/admin/api/ministry-roles' + (isNew ? '' : '/' + _volActiveMRoleId);
  api(url, {
    method: method, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name, ministry: ministry, description: desc, commitment: commitment, training: training, active: active })
  }).then(function(d) {
    if (!d.ok && !d.id) { alert(d.error || 'Save failed'); return; }
    if (isNew && d.id) _volActiveMRoleId = d.id;
    volLoadMinistryRoles();
  }).catch(function(e) { alert('Error: ' + e); });
}

function volDeleteMinistryRole(id) {
  if (!confirm('Delete this role? Existing sign-ups will not be affected.')) return;
  api('/admin/api/ministry-roles/' + id, { method: 'DELETE' })
    .then(function() { _volActiveMRoleId = null; volLoadMinistryRoles(); }).catch(function(err) { if (err.message !== 'Unauthorized') alert('Error: ' + err.message); });
}
</script>
`;
