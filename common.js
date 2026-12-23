// Shared by both questionnaires: link tags, consent, saving.
var WS = (function(){
  function $(id){ return document.getElementById(id); }
  var q = new URLSearchParams(location.search);
  var group = (q.get("g") || "").toLowerCase();
  if (["staff","candidate","sample"].indexOf(group) < 0) group = "";
  var team = (q.get("team") || "").slice(0, 40);

  // Start is enabled once a name is typed.
  function wireIntro(onStart){
    var name = $("name"), start = $("start");
    function check(){ start.disabled = !name.value.trim(); }
    name.addEventListener("input", check); check();
    start.onclick = function(){ onStart(name.value.trim().slice(0, 80), $("consent").checked); };
  }

  // Posts the record. Falls back to copy and send when there is nowhere to save.
  function save(record, consent){
    var el = $("saveStatus");
    if (!consent){ el.textContent = "Not saved, because you did not tick the save box. Copy your result and send it back to the person who asked you."; return; }
    el.textContent = "Saving your result…";
    record.group = group; record.team = team; record.consent = true; record.at = new Date().toISOString();
    fetch("/api/results", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(record)})
      .then(function(r){ return r.ok ? r.json() : Promise.reject(new Error("not saved")); })
      .then(function(j){ if (!j || !j.saved) throw new Error("not saved"); el.textContent = "Saved. You do not need to send anything."; })
      .catch(function(){ el.textContent = "Could not save automatically. Copy your result and send it back to the person who asked you."; });
  }

  function copy(txt){
    var btn = $("copy");
    function fallback(){ $("copied").textContent = txt; btn.textContent = "Select the text below and copy it"; }
    try { navigator.clipboard.writeText(txt).then(function(){ btn.textContent = "Copied"; }, fallback); } catch (e) { fallback(); }
  }
  return {$: $, wireIntro: wireIntro, save: save, copy: copy};
})();
