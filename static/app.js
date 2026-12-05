const sb=supabase.createClient(SC.url,SC.key);
async function requireUser(){let {data:{session}}=await sb.auth.getSession();if(!session){if(location.pathname!=="/")location="/";return null;}if(location.pathname!=="/"){const {data:p}=await sb.from("perfiles").select("rol,activo").eq("user_id",session.user.id).maybeSingle();if(!p||!p.activo){await sb.auth.signOut();alert("Tu cuenta todavía no tiene un perfil autorizado.");location="/";return null;}const adminPages=["/dashboard","/vendedores","/boletas","/escanear"];const activityPages=["/actividades","/inscripciones"];
if(adminPages.includes(location.pathname)&&p.rol!=="ADMIN"){location=p.rol==="VENDEDOR"?"/vendedor":p.rol==="EJECUTIVO"?"/ejecutivo":"/";return null;}
if(activityPages.includes(location.pathname)&&!["ADMIN","EJECUTIVO"].includes(p.rol)){location=p.rol==="VENDEDOR"?"/vendedor":"/";return null;}if(location.pathname==="/vendedor"&&p.rol!=="VENDEDOR"){location=p.rol==="ADMIN"?"/dashboard":p.rol==="EJECUTIVO"?"/ejecutivo":"/";return null;}
if(location.pathname==="/ejecutivo"&&p.rol!=="EJECUTIVO"&&p.rol!=="ADMIN"){location=p.rol==="VENDEDOR"?"/vendedor":"/";return null;}if(["/entrada","/entrada-pantalla"].includes(location.pathname)&&!["ADMIN","ENTRADA"].includes(p.rol)){location=p.rol==="VENDEDOR"?"/vendedor":p.rol==="EJECUTIVO"?"/ejecutivo":"/";return null;}}return session}
if(location.pathname!=="/") requireUser();
async function login(){let email=document.querySelector("#email").value,password=document.querySelector("#password").value;let {error}=await sb.auth.signInWithPassword({email,password});document.querySelector("#msg").textContent=error?error.message:"Acceso correcto";if(!error){const {data:{user}}=await sb.auth.getUser();const {data:p}=await sb.from("perfiles").select("rol,activo").eq("user_id",user?.id).maybeSingle();if(!p||!p.activo){await sb.auth.signOut();document.querySelector("#msg").textContent="Esta cuenta todavía no tiene acceso autorizado.";return;}location=p.rol==="VENDEDOR"?"/vendedor":p.rol==="EJECUTIVO"?"/ejecutivo":p.rol==="ADMIN"?"/dashboard":"/"}}
function mostrarActivacionVendedor(){
 document.querySelector("#activarVendedor")?.classList.toggle("d-none");
}
async function activarVendedor(){
 const email=document.querySelector("#altaEmail")?.value.trim();
 const password=document.querySelector("#altaPassword")?.value;
 const msg=document.querySelector("#msg");
 if(!email||!password){msg.textContent="Completa el correo y la contraseña.";return;}
 if(password.length<12){msg.textContent="La contraseña debe tener al menos 12 caracteres.";return;}
 const {data,error}=await sb.auth.signUp({email,password});
 if(error){msg.textContent="No se pudo activar: "+error.message;return;}
 // La asignación VENDEDOR se efectúa por servidor únicamente cuando se confirma el correo autorizado.
 if(data?.session){await sb.auth.signOut();}
 msg.textContent="Si el registro fue aceptado, revisa tu correo y confirma el enlace para activar el acceso.";
}

let entryScanner=null;
async function loadEntrada(){
  const {data,error}=await sb.rpc("resumen_entrada");
  const box=document.querySelector("#entryKpis");
  if(!box)return;
  if(error){box.innerHTML='<div class="col-12"><div class="alert alert-danger">No se pudo cargar el resumen de entrada.</div></div>';return;}
  const x=data?.[0]||{};
  box.innerHTML=[
    ["Pagadas pendientes",x.pagadas_pendientes||0],
    ["Entradas registradas",x.entradas_registradas||0],
    ["Total validables",x.total_validables||0]
  ].map(v=>'<div class="col-4"><div class="card kpi p-3 text-center"><small class="text-muted">'+v[0]+'</small><b class="fs-4">'+v[1]+'</b></div></div>').join("");
}
function renderEntradaResultado(r){
  const box=document.querySelector("#entryResult");
  if(!box)return;
  const num=r?.numero||"";
  if(r?.resultado==="OK"){
    box.innerHTML='<div class="alert alert-success text-center py-4"><div class="display-4">✅</div><h2 class="mb-1">ENTRADA VÁLIDA</h2><div class="fs-3">Boleta #'+num+'</div>'+(r.comprador?'<div class="mt-2"><b>Comprador:</b> '+r.comprador+'</div>':'')+'</div>';
  }else if(r?.resultado==="YA_UTILIZADA"){
    box.innerHTML='<div class="alert alert-danger text-center py-4"><div class="display-4">⛔</div><h2 class="mb-1">BOLETA YA UTILIZADA</h2><div class="fs-3">#'+num+'</div></div>';
  }else if(r?.resultado==="NO_PAGADA"){
    box.innerHTML='<div class="alert alert-warning text-center py-4"><div class="display-4">⚠️</div><h2 class="mb-1">BOLETA NO PAGADA</h2><div class="fs-3">#'+num+'</div><div>Estado actual: '+(r.estado||"")+'</div></div>';
  }else{
    box.innerHTML='<div class="alert alert-danger text-center py-4"><div class="display-4">❌</div><h2 class="mb-1">BOLETA NO ENCONTRADA</h2></div>';
  }
}
async function validarEntradaQR(codigo){
  const {data,error}=await sb.rpc("validar_entrada",{p_codigo_qr:codigo});
  if(error){document.querySelector("#entryResult").innerHTML='<div class="alert alert-danger">'+error.message+'</div>';return;}
  renderEntradaResultado(data?.[0]);
  await loadEntrada();
}
async function validarEntradaManual(){
  const input=document.querySelector("#entryNumero");
  const numero=input?.value.trim();
  if(!numero){alert("Escribe el número de la boleta.");return;}
  const {data,error}=await sb.rpc("validar_entrada_numero",{p_numero:numero});
  if(error){document.querySelector("#entryResult").innerHTML='<div class="alert alert-danger">'+error.message+'</div>';return;}
  renderEntradaResultado(data?.[0]);
  if(input)input.value="";
  await loadEntrada();
}
async function iniciarScannerEntrada(){
  const panel=document.querySelector("#entryScanPanel");
  panel?.classList.remove("d-none");
  if(entryScanner)return;
  entryScanner=new Html5Qrcode("entryReader");
  try{
    await entryScanner.start(
      {facingMode:"environment"},
      {fps:10,qrbox:{width:250,height:250}},
      async decoded=>{
        await cerrarScannerEntrada();
        await validarEntradaQR(decoded);
      }
    );
  }catch(e){
    panel?.classList.add("d-none");
    entryScanner=null;
    document.querySelector("#entryResult").innerHTML='<div class="alert alert-danger">No se pudo abrir la cámara. Verifica el permiso del navegador.</div>';
  }
}
async function cerrarScannerEntrada(){
  if(entryScanner){
    try{await entryScanner.stop();}catch(e){}
    try{await entryScanner.clear();}catch(e){}
    entryScanner=null;
  }
  document.querySelector("#entryScanPanel")?.classList.add("d-none");
}


let entryScreenResetTimer=null;
function setEntryScreenState(kind,title,subtitle,detail){
  const box=document.querySelector("#entryScreenResult");
  if(!box)return;
  box.className="entry-screen-result entry-screen-"+kind;
  const icon=kind==="ok"?"✅":kind==="ticket"?"🎫":kind==="warning"?"⚠️":kind==="danger"?"⛔":"🎟️";
  box.innerHTML='<div class="entry-screen-icon">'+icon+'</div><div class="entry-screen-main">'+title+'</div>'+(subtitle?'<div class="entry-screen-sub">'+subtitle+'</div>':'')+(detail?'<div class="entry-screen-note">'+detail+'</div>':'');
}
function resetEntradaPantalla(){
  setEntryScreenState("ready","Acerque el código QR al lector","","El sistema validará la boleta automáticamente.");
  const input=document.querySelector("#entryQrInput");
  if(input){input.value="";input.focus();}
}
async function actualizarStatsPantalla(){
  const {data}=await sb.rpc("resumen_entrada");
  const x=data?.[0]||{};
  const box=document.querySelector("#entryScreenStats");
  if(box)box.innerHTML='<div><b>'+Number(x.entradas_registradas||0)+'</b><span>Entradas registradas</span></div><div><b>'+Number(x.pagadas_pendientes||0)+'</b><span>Pagadas pendientes</span></div>';
}
async function procesarQrPantalla(codigo){
  const limpio=(codigo||"").trim();
  if(!limpio)return;
  const input=document.querySelector("#entryQrInput");
  if(input)input.disabled=true;
  setEntryScreenState("ticket","Validando boleta…","","");
  const esNumero=/^\d+$/.test(limpio);
  const {data,error}=esNumero
    ? await sb.rpc("validar_entrada_numero",{p_numero:limpio})
    : await sb.rpc("validar_entrada_pantalla",{p_codigo_qr:limpio});
  if(error){
    setEntryScreenState("danger","Error de validación","","Solicite asistencia al personal.");
  }else{
    const r=data?.[0]||{};
    if(r.resultado==="OK"){
      const nombre=r.comprador?("¡Bienvenido, "+r.comprador+"!"):"¡Bienvenido!";
      const detalleVendedor=r.vendedor?(" • Vendedor: "+r.vendedor):"";
      setEntryScreenState("ok",nombre,"Boleta #"+(r.numero||"")+" VÁLIDA","Entrada autorizada"+detalleVendedor+". ¡Disfrute San Compartiendo 2026!");
    }else if(r.resultado==="NO_PAGADA"){
      setEntryScreenState("warning","PASE POR BOLETERÍA","Boleta #"+(r.numero||""),"Esta boleta no figura como pagada. Verifique en boletería antes de ingresar.");
    }else if(r.resultado==="YA_UTILIZADA"){
      setEntryScreenState("danger","BOLETA YA UTILIZADA","Boleta #"+(r.numero||""),"Solicite asistencia al personal de entrada.");
    }else{
      setEntryScreenState("danger","BOLETA NO ENCONTRADA","","Verifique el código o solicite asistencia.");
    }
  }
  await actualizarStatsPantalla();
  if(input)input.disabled=false;
  clearTimeout(entryScreenResetTimer);
  entryScreenResetTimer=setTimeout(resetEntradaPantalla,5500);
}
async function loadEntradaPantalla(){
  document.body.classList.add("entry-display-mode");
  await actualizarStatsPantalla();
  resetEntradaPantalla();
  const input=document.querySelector("#entryQrInput");
  if(!input)return;
  input.addEventListener("keydown",async e=>{
    if(e.key==="Enter"){
      e.preventDefault();
      const codigo=input.value;
      input.value="";
      await procesarQrPantalla(codigo);
    }
  });
  document.addEventListener("click",()=>input.focus());
  window.addEventListener("focus",()=>input.focus());
}
async function pantallaCompletaEntrada(){
  try{
    if(!document.fullscreenElement)await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  }catch(e){}
}


let actividadesCache=[];
async function loadActividades(){
  const [{data:acts,error},{data:ins}]=await Promise.all([
    sb.from("actividades_inscripcion").select("*").eq("activo",true).order("id"),
    sb.from("inscripciones_actividad").select("id,actividad_id,estado")
  ]);
  const box=document.querySelector("#actividadCards");
  if(!box)return;
  if(error){box.innerHTML='<div class="col-12"><div class="alert alert-danger">'+error.message+'</div></div>';return;}
  actividadesCache=acts||[];
  box.innerHTML=actividadesCache.map(a=>{
    const lista=(ins||[]).filter(i=>i.actividad_id===a.id);
    const confirmadas=lista.filter(i=>i.estado==="CONFIRMADA").length;
    const rango=a.edad_max_meses==null
      ? (a.edad_min_meses/12)+' años en adelante'
      : (a.edad_min_meses/12)+' a '+(a.edad_max_meses/12)+' años';
    return '<div class="col-md-6"><div class="card p-4 h-100 shadow-sm"><div class="d-flex justify-content-between gap-2"><div><h3 class="h4 mb-1">'+a.nombre+'</h3><div class="text-muted">'+rango+'</div></div><span class="badge text-bg-secondary align-self-start">'+a.estado+'</span></div><div class="row text-center mt-4"><div class="col-6"><div class="fs-2 fw-bold">'+lista.length+'</div><small>Inscritos</small></div><div class="col-6"><div class="fs-2 fw-bold">'+confirmadas+'</div><small>Confirmados</small></div></div><a class="btn btn-primary mt-4" href="/inscripciones?actividad='+a.id+'">Registrar participante</a></div></div>';
  }).join("");
}

let actividadInscripcionActual=null;
let tallasInscripcion=[];
async function loadInscripcionActividad(){
  const [{data:acts,error},{data:tallas}]=await Promise.all([
    sb.from("actividades_inscripcion").select("*").eq("activo",true).order("id"),
    sb.from("actividad_tallas").select("*").order("orden")
  ]);
  if(error){document.querySelector("#iaMsg").innerHTML='<div class="alert alert-danger">'+error.message+'</div>';return;}
  actividadesCache=acts||[];tallasInscripcion=tallas||[];
  const sel=document.querySelector("#iaActividad");
  sel.innerHTML=actividadesCache.map(a=>'<option value="'+a.id+'">'+a.nombre+'</option>').join("");
  const q=new URLSearchParams(location.search).get("actividad");
  if(q&&actividadesCache.some(a=>String(a.id)===q))sel.value=q;
  cambiarActividadInscripcion();
}
function cambiarActividadInscripcion(){
  const id=Number(document.querySelector("#iaActividad")?.value);
  actividadInscripcionActual=actividadesCache.find(a=>a.id===id)||null;
  if(!actividadInscripcionActual)return;
  const tutor=actividadInscripcionActual.solicita_tutor;
  document.querySelector("#iaTutorBox")?.classList.toggle("d-none",!tutor);
  document.querySelector("#iaContactoJoven")?.classList.toggle("d-none",tutor);
  document.querySelector("#iaMotivacionBox")?.classList.toggle("d-none",!actividadInscripcionActual.solicita_motivacion);
  document.querySelector("#iaTutorNombre").required=tutor;
  document.querySelector("#iaTutorTelefono").required=tutor;
  document.querySelector("#iaTelefono").required=!tutor;
  document.querySelector("#iaCorreo").required=!tutor;
  document.querySelector("#iaMotivacion").required=!!actividadInscripcionActual.solicita_motivacion;
  const talla=document.querySelector("#iaTalla");
  talla.innerHTML=tallasInscripcion.filter(t=>t.actividad_id===id).map(t=>'<option value="'+t.talla+'">'+t.talla+'</option>').join("");
  mostrarEdadInscripcion();
}
function toggleTallaInscripcion(){
  const yes=document.querySelector("#iaCompraTshirt")?.value==="true";
  document.querySelector("#iaTallaBox")?.classList.toggle("d-none",!yes);
  if(document.querySelector("#iaTalla"))document.querySelector("#iaTalla").required=yes;
}
function calcularEdadMeses(fecha,ref){
  if(!fecha)return null;
  const n=new Date(fecha+"T00:00:00"),r=ref?new Date(ref+"T00:00:00"):new Date();
  let m=(r.getFullYear()-n.getFullYear())*12+(r.getMonth()-n.getMonth());
  if(r.getDate()<n.getDate())m--;
  return m;
}
function mostrarEdadInscripcion(){
  const fecha=document.querySelector("#iaFechaNacimiento")?.value;
  if(!fecha||!actividadInscripcionActual){document.querySelector("#iaEdad").value="";return;}
  const meses=calcularEdadMeses(fecha,actividadInscripcionActual.fecha_inicio);
  if(meses==null)return;
  document.querySelector("#iaEdad").value=(meses/12).toFixed(1)+" años";
  const okMin=actividadInscripcionActual.edad_min_meses==null||meses>=actividadInscripcionActual.edad_min_meses;
  const okMax=actividadInscripcionActual.edad_max_meses==null||meses<=actividadInscripcionActual.edad_max_meses;
  const msg=document.querySelector("#iaMsg");
  if(!okMin||!okMax)msg.innerHTML='<div class="alert alert-warning">La edad está fuera del rango definido para '+actividadInscripcionActual.nombre+'.</div>';
  else if(msg?.textContent?.includes("fuera del rango"))msg.innerHTML="";
}
async function registrarInscripcionActividad(){
  const msg=document.querySelector("#iaMsg");
  const btn=document.querySelector('#frmInscripcion button[type="submit"]');
  if(btn)btn.disabled=true;
  const tutor=!!actividadInscripcionActual?.solicita_tutor;
  const payload={
    p_actividad_id:Number(document.querySelector("#iaActividad").value),
    p_nombre_completo:document.querySelector("#iaNombre").value.trim(),
    p_fecha_nacimiento:document.querySelector("#iaFechaNacimiento").value,
    p_sector:document.querySelector("#iaSector").value.trim(),
    p_telefono_whatsapp:tutor?"":document.querySelector("#iaTelefono").value.trim(),
    p_correo_electronico:tutor?"":document.querySelector("#iaCorreo").value.trim(),
    p_bautizo:document.querySelector("#iaBautizo").checked,
    p_primera_comunion:document.querySelector("#iaPrimeraComunion").checked,
    p_confirmacion:document.querySelector("#iaConfirmacion").checked,
    p_compra_tshirt:document.querySelector("#iaCompraTshirt").value==="true",
    p_talla_tshirt:document.querySelector("#iaCompraTshirt").value==="true"?document.querySelector("#iaTalla").value:"",
    p_participa_primera_vez:document.querySelector("#iaPrimeraVez").value==="true",
    p_estudiante_politecnico:document.querySelector("#iaPolitecnico").value==="true",
    p_motivacion:actividadInscripcionActual?.solicita_motivacion?document.querySelector("#iaMotivacion").value.trim():"",
    p_telefono_emergencia:document.querySelector("#iaEmergencia").value.trim(),
    p_nombre_tutor:tutor?document.querySelector("#iaTutorNombre").value.trim():"",
    p_telefono_tutor:tutor?document.querySelector("#iaTutorTelefono").value.trim():"",
    p_correo_tutor:tutor?document.querySelector("#iaTutorCorreo").value.trim():""
  };
  const {data,error}=await sb.rpc("admin_registrar_inscripcion",payload);
  if(error){
    msg.innerHTML='<div class="alert alert-danger">'+error.message+'</div>';
  }else{
    const r=data?.[0]||{};
    msg.innerHTML='<div class="alert alert-success"><h4 class="alert-heading">Inscripción registrada</h4><div><b>Código:</b> '+(r.codigo_inscripcion||"")+'</div><div><b>Edad:</b> '+(r.edad_anos||"")+' años</div></div>';
    document.querySelector("#frmInscripcion").reset();
    cambiarActividadInscripcion();toggleTallaInscripcion();
  }
  if(btn)btn.disabled=false;
}
document.querySelector("#logout")?.addEventListener("click",async()=>{await sb.auth.signOut();location="/"});
async function loadDashboard(){let {data}=await sb.from("boletas").select("estado,precio");let counts={};let vendido=0;(data||[]).forEach(x=>{counts[x.estado]=(counts[x.estado]||0)+1;if(["PAGADA","UTILIZADA"].includes(x.estado))vendido+=Number(x.precio)});let vals=[["Total",(data||[]).length],["Disponibles",counts.DISPONIBLE||0],["Asignadas",counts.ASIGNADA||0],["Pagadas",(counts.PAGADA||0)+(counts.UTILIZADA||0)],["Entradas",counts.UTILIZADA||0],["Vendido","RD$ "+vendido.toLocaleString()]];document.querySelector("#kpis").innerHTML=vals.map(v=>`<div class="col-6 col-lg-4"><div class="card kpi shadow-sm p-3"><small class="text-muted">${v[0]}</small><div class="fs-3 fw-bold">${v[1]}</div></div></div>`).join("")}
let vendedoresCache=[];
async function loadVendedores(){
  const [{data:vendedores,error},{data:boletas},{data:entregas}]=await Promise.all([
    sb.from("vendedores").select("*").order("nombre"),
    sb.from("boletas").select("vendedor_id,estado,precio"),
    sb.from("entregas_dinero").select("vendedor_id,monto")
  ]);
  if(error){sellerList.innerHTML=error.message;return;}
  vendedoresCache=vendedores||[];
  sellerList.innerHTML=vendedoresCache.map(v=>{
    const bs=(boletas||[]).filter(b=>b.vendedor_id===v.id);
    const pagadas=bs.filter(b=>["PAGADA","UTILIZADA"].includes(b.estado));
    const pendientes=bs.filter(b=>b.estado==="ASIGNADA");
    const vendido=pagadas.reduce((s,b)=>s+Number(b.precio||0),0);
    const entregado=(entregas||[]).filter(e=>e.vendedor_id===v.id).reduce((s,e)=>s+Number(e.monto||0),0);
    const porEntregar=Math.max(0,vendido-entregado);
    return `<div class="card p-3 mb-3 shadow-sm">
      <div class="d-flex justify-content-between align-items-start"><div><b class="fs-5">${v.nombre}</b><div>${v.telefono||""}</div><small class="text-muted">${v.email||""}</small></div><span class="badge ${v.activo?"text-bg-success":"text-bg-secondary"}">${v.activo?"Activo":"Inactivo"}</span></div><div class="d-flex gap-2 mt-2"><button type="button" class="btn btn-sm btn-outline-primary" onclick="editarVendedor(${v.id})">Editar</button><button type="button" class="btn btn-sm btn-outline-danger" onclick="borrarVendedor(${v.id})">Borrar</button></div>
      <hr class="my-2">
      <div class="row g-2 text-center">
        <div class="col-4"><small class="text-muted d-block">Asignadas</small><b>${bs.length}</b></div>
        <div class="col-4"><small class="text-muted d-block">Pagadas</small><b>${pagadas.length}</b></div>
        <div class="col-4"><small class="text-muted d-block">Pendientes</small><b>${pendientes.length}</b></div>
        <div class="col-4"><small class="text-muted d-block">Vendido</small><b>RD$ ${vendido.toLocaleString()}</b></div>
        <div class="col-4"><small class="text-muted d-block">Entregado</small><b>RD$ ${entregado.toLocaleString()}</b></div>
        <div class="col-4"><small class="text-muted d-block">Por entregar</small><b>RD$ ${porEntregar.toLocaleString()}</b></div>
      </div>
    </div>`;
  }).join("");
}
async function crearVendedor(){const nombre=vn.value.trim(),telefono=vt.value.trim(),email=ve.value.trim();if(!nombre){alert("Escribe el nombre del vendedor.");return;}let {error}=await sb.from("vendedores").insert({nombre,telefono:telefono||null,email:email||null});if(error){alert(error.message);return;}vn.value="";vt.value="";ve.value="";alert("Vendedor creado");await loadVendedores();}
async function editarVendedor(id){const v=vendedoresCache.find(x=>x.id===id);if(!v){alert("No se encontró el vendedor.");return;}const n=prompt("Nombre:",v.nombre||"");if(n===null)return;const t=prompt("Teléfono:",v.telefono||"");if(t===null)return;const e=prompt("Correo:",v.email||"");if(e===null)return;const estado=confirm("Aceptar = vendedor ACTIVO.\nCancelar = INACTIVO.");const {error}=await sb.from("vendedores").update({nombre:n.trim(),telefono:t.trim()||null,email:e.trim()||null,activo:estado}).eq("id",id);if(error){alert("No se pudo modificar: "+error.message);return;}alert("Vendedor actualizado.");await loadVendedores();}
async function borrarVendedor(id){const v=vendedoresCache.find(x=>x.id===id);if(!v){alert("No se encontró el vendedor.");return;}if(!confirm("¿Borrar a "+v.nombre+"?\n\nSolo podrá eliminarse si no tiene boletas, entregas o una cuenta vinculada."))return;const {error}=await sb.from("vendedores").delete().eq("id",id);if(error){alert("No se puede borrar este vendedor porque tiene información relacionada. Puedes editarlo y dejarlo Inactivo.\n\nDetalle: "+error.message);return;}alert("Vendedor eliminado.");await loadVendedores();}
async function loadBoletas(){let [{data:b},{data:v}]=await Promise.all([sb.from("boletas").select("id,numero,estado,vendedor_id,vendida_a,area_pastoral_comprador").order("numero"),sb.from("vendedores").select("id,nombre").eq("activo",true).order("nombre")]);window.adminVendedores=v||[];const vendedorNombre=id=>(v||[]).find(z=>z.id===id)?.nombre||"Sin asignar";vend.innerHTML='<option value="">Seleccione vendedor</option>'+(v||[]).map(x=>`<option value="${x.id}">${x.nombre}</option>`).join("");tickets.innerHTML='<div class="card p-2 mb-3 sticky-top"><div class="d-flex gap-2 flex-wrap"><button class="btn btn-outline-primary btn-sm" onclick="compradorMultiple(\'.admin-ticket-check\',loadBoletas)">Asignar comprador a seleccionadas</button><button class="btn btn-success btn-sm" onclick="pagarMultiple(\'.admin-ticket-check\',loadBoletas)">Marcar seleccionadas pagadas</button><button class="btn btn-outline-danger btn-sm" onclick="borrarCompradorMultiple(\'.admin-ticket-check\',loadBoletas)">Borrar comprador</button></div></div>'+(b||[]).map(x=>`<div class="card p-2 mb-2 shadow-sm"><div class="d-flex flex-row justify-content-between align-items-center gap-2"><div class="d-flex gap-2 align-items-start"><input class="form-check-input admin-ticket-check" type="checkbox" value="${x.id}" ${x.estado==="ASIGNADA"?"":"disabled"}><div><b>#${x.numero}</b><div class="small"><b>Vendedor:</b> ${vendedorNombre(x.vendedor_id)}</div><div class="small text-muted">Vendida a: ${x.vendida_a||"Sin registrar"}</div><div class="small text-muted">Área: ${x.area_pastoral_comprador||"Sin registrar"}</div></div></div><div class="d-flex gap-2 align-items-center flex-wrap justify-content-end"><span class="badge text-bg-secondary">${x.estado}</span>${x.estado==="ASIGNADA"?`<button class="btn btn-sm btn-outline-primary" onclick="registrarComprador(${x.id},\'${x.numero}\',\'${(x.vendida_a||"").replaceAll("\'","\\\'")}\',\'${x.area_pastoral_comprador||""}\')">${x.vendida_a?"Editar comprador":"Vendida a"}</button>${x.vendida_a?`<button class="btn btn-sm btn-outline-danger" onclick="borrarComprador(${x.id},\'${x.numero}\',loadBoletas)">Borrar comprador</button>`:""}<button class="btn btn-sm btn-success" onclick="marcarPagada(${x.id},\'${x.numero}\')">Marcar pagada</button>`:x.estado==="PAGADA"?`<button class="btn btn-sm btn-outline-danger" onclick="corregirVenta(${x.id},\'${x.numero}\')">Corregir venta</button>`:""}${["ASIGNADA","PAGADA"].includes(x.estado)?`<button class="btn btn-sm btn-outline-secondary" onclick="reasignarBoleta(${x.id},\'${x.numero}\',${x.vendedor_id||"null"})">Reasignar</button>`:""}</div></div></div>`).join("")}
function idsSeleccionados(selector){return [...document.querySelectorAll(selector+":checked")].map(x=>Number(x.value));}
async function compradorMultiple(selector,reload){const ids=idsSeleccionados(selector);if(!ids.length){alert("Selecciona al menos una boleta ASIGNADA.");return;}const nombre=prompt("Nombre del comprador para "+ids.length+" boleta(s):");if(nombre===null||!nombre.trim())return;const ops=["CJ","ADS","Escuela Básica","Politécnico","Deporte","Otros"];const s=prompt("Área:\n1. CJ\n2. ADS\n3. Escuela Básica\n4. Politécnico\n5. Deporte\n6. Otros");if(s===null)return;const n=Number(s);if(!Number.isInteger(n)||n<1||n>6){alert("Selección no válida.");return;}if(!confirm("Vas a asignar "+ids.length+" boleta(s) a "+nombre.trim()+" — "+ops[n-1]+".\n\n¿Confirmas esta acción?"))return;const {data,error}=await sb.rpc("actualizar_comprador_boletas",{p_boleta_ids:ids,p_vendida_a:nombre.trim(),p_area:ops[n-1]});if(error){alert(error.message);return;}alert(data+" boleta(s) actualizadas.");await reload();}
async function borrarCompradorMultiple(selector,reload){const ids=idsSeleccionados(selector);if(!ids.length){alert("Selecciona al menos una boleta ASIGNADA.");return;}if(!confirm("Vas a borrar el nombre y área del comprador de "+ids.length+" boleta(s).\n\n¿Confirmas esta acción?"))return;const {data,error}=await sb.rpc("limpiar_comprador_boletas",{p_boleta_ids:ids});if(error){alert("No se pudo borrar: "+error.message);return;}alert(data+" boleta(s) actualizadas.");await reload();}
async function pagarMultiple(selector,reload){const ids=idsSeleccionados(selector);if(!ids.length){alert("Selecciona al menos una boleta ASIGNADA.");return;}if(!confirm("Vas a marcar "+ids.length+" boleta(s) como PAGADAS.\n\n¿Confirmas esta acción?"))return;const {data,error}=await sb.rpc("marcar_boletas_pagadas",{p_boleta_ids:ids});if(error){alert(error.message);return;}alert(data+" boleta(s) marcadas como pagadas.");await reload();}
async function asignar(){
  const vendedorId=Number(vend.value);
  const desde=Number(document.querySelector("#desde")?.value);
  const hasta=Number(document.querySelector("#hasta")?.value);
  if(!vendedorId||!desde||!hasta){alert("Selecciona vendedor y rango de boletas.");return;}
  if(desde>hasta){alert("El número inicial no puede ser mayor que el final.");return;}
  const {data,error}=await sb.rpc("asignar_boletas",{p_vendedor_id:vendedorId,p_numero_desde:desde,p_numero_hasta:hasta});
  if(error){alert("No se pudo asignar: "+error.message);return;}
  alert(data+" boleta(s) asignada(s) correctamente.");
  await loadBoletas();
}

async function reasignarBoleta(boletaId,numero,vendedorActual){const vs=(window.adminVendedores||[]).filter(v=>v.id!==vendedorActual);if(!vs.length){alert("No hay otro vendedor activo disponible.");return;}const menu=vs.map((v,i)=>(i+1)+". "+v.nombre).join("\n");const sel=prompt("Reasignar boleta #"+numero+" a:\n\n"+menu);if(sel===null)return;const n=Number(sel);if(!Number.isInteger(n)||n<1||n>vs.length){alert("Selecciona un número válido.");return;}const nuevo=vs[n-1];const motivo=prompt("Motivo de la reasignación:");if(motivo===null)return;if(!motivo.trim()){alert("Debes indicar el motivo.");return;}if(!confirm("¿Reasignar la boleta #"+numero+" a "+nuevo.nombre+"?"))return;const {data,error}=await sb.rpc("admin_reasignar_boleta",{p_boleta_id:boletaId,p_nuevo_vendedor_id:nuevo.id,p_motivo:motivo.trim()});if(error){alert("No se pudo reasignar: "+error.message);return;}if(data){alert("Boleta #"+numero+" reasignada a "+nuevo.nombre+".");await loadBoletas();}}
async function corregirVenta(boletaId,numero){const motivo=prompt("Motivo de la corrección de la boleta #"+numero+":");if(motivo===null)return;if(!motivo.trim()){alert("Debes indicar el motivo.");return;}if(!confirm("La boleta #"+numero+" volverá a estado ASIGNADA y dejará de contar como vendida. ¿Continuar?"))return;const {data,error}=await sb.rpc("admin_revertir_boleta_pagada",{p_boleta_id:boletaId,p_motivo:motivo.trim()});if(error){alert("No se pudo corregir: "+error.message);return;}if(data){alert("Venta corregida. La boleta #"+numero+" volvió a ASIGNADA.");await loadBoletas();}}
async function marcarPagada(boletaId,numero){if(!confirm("¿Marcar la boleta #"+numero+" como pagada?"))return;const {data,error}=await sb.rpc("marcar_boleta_pagada",{p_boleta_id:boletaId});if(error){alert("No se pudo registrar el pago: "+error.message);return;}if(!data){alert("La boleta no pudo marcarse como pagada. Verifica su estado.");return;}alert("Boleta #"+numero+" marcada como PAGADA.");await loadBoletas();}


async function borrarComprador(boletaId,numero,reload){if(!confirm("¿Borrar el nombre y área del comprador de la boleta #"+numero+"?"))return;const {data,error}=await sb.rpc("limpiar_comprador_boletas",{p_boleta_ids:[boletaId]});if(error){alert("No se pudo borrar: "+error.message);return;}if(data){alert("Datos del comprador eliminados.");await reload();}}
async function registrarComprador(boletaId,numero,actual,areaActual){
  const nombre=prompt("¿A quién se vendió la boleta #"+numero+"?",actual||"");
  if(nombre===null)return false;
  const limpio=nombre.trim();
  if(!limpio){alert("Escribe el nombre del comprador.");return false;}
  const opciones=["CJ","ADS","Escuela Básica","Politécnico","Deporte","Otros"];
  const mensaje="Área pastoral del comprador:\n1. CJ\n2. ADS\n3. Escuela Básica\n4. Politécnico\n5. Deporte\n6. Otros";
  const previo=opciones.indexOf(areaActual);
  const sel=prompt(mensaje,previo>=0?String(previo+1):"");
  if(sel===null)return false;
  const n=Number(sel);
  if(!Number.isInteger(n)||n<1||n>6){alert("Selecciona un número del 1 al 6.");return false;}
  const area=opciones[n-1];
  const {data,error}=await sb.rpc("actualizar_comprador_boletas",{
    p_boleta_ids:[boletaId],
    p_vendida_a:limpio,
    p_area:area
  });
  if(error){alert("No se pudo guardar: "+error.message);return false;}
  if(Number(data)!==1){alert("La boleta no pudo actualizarse. Verifica que esté ASIGNADA.");return false;}
  alert("Comprador y área pastoral registrados.");
  if(document.querySelector("#tickets"))await loadBoletas();
  return true;
}

let sellerBoletas=[],sellerScanner=null;
async function loadSellerPortal(){
 const {data:{user}}=await sb.auth.getUser(); if(!user)return;
 const {data:p,error}=await sb.from("perfiles").select("rol,vendedor_id,nombre").eq("user_id",user.id).single();
 if(error||p?.rol!=="VENDEDOR"||!p.vendedor_id){sellerTicketResult.innerHTML='<div class="alert alert-danger">Esta cuenta no está vinculada a un vendedor.</div>';return;}
 const {data:v}=await sb.from("vendedores").select("nombre").eq("id",p.vendedor_id).single();
 sellerName.textContent=v?.nombre||p.nombre||"Vendedor";
 const {data:b}=await sb.from("boletas").select("id,numero,codigo_qr,estado,precio,vendida_a,area_pastoral_comprador").eq("vendedor_id",p.vendedor_id).order("numero");
 sellerBoletas=b||[];
 const pag=sellerBoletas.filter(x=>["PAGADA","UTILIZADA"].includes(x.estado)), pen=sellerBoletas.filter(x=>x.estado==="ASIGNADA");
 const monto=pag.reduce((s,x)=>s+Number(x.precio||0),0);
 sellerKpis.innerHTML=[["Asignadas",sellerBoletas.length],["Pagadas",pag.length],["Pendientes",pen.length],["Vendido","RD$ "+monto.toLocaleString()]].map(x=>'<div class="col-6"><div class="card shadow-sm p-3 text-center"><small class="text-muted">'+x[0]+'</small><b class="fs-4">'+x[1]+'</b></div></div>').join("");
 renderSellerTickets();
}
function sellerTicketCard(x){
 const editable=x.estado==="ASIGNADA";
 return '<div class="card p-3 mb-2 shadow-sm"><div class="d-flex justify-content-between"><div class="d-flex gap-2"><input class="form-check-input seller-ticket-check" type="checkbox" value="'+x.id+'" '+(editable?'':'disabled')+'><b>#'+x.numero+'</b></div><span class="badge text-bg-secondary">'+x.estado+'</span></div><div class="small mt-2">Vendida a: <b>'+(x.vendida_a||"Sin registrar")+'</b></div><div class="small">Área: <b>'+(x.area_pastoral_comprador||"Sin registrar")+'</b></div>'+(editable?'<div class="d-grid gap-2 mt-3"><button class="btn btn-outline-primary" onclick="sellerEditar('+x.id+')">Registrar / editar comprador</button><button class="btn btn-success" onclick="sellerPagar('+x.id+',\''+x.numero+'\')">Marcar pagada</button>'+(x.vendida_a?'<button class="btn btn-outline-danger" onclick="borrarComprador('+x.id+',\''+x.numero+'\',loadSellerPortal)">Borrar comprador</button>':'')+'</div>':"")+'</div>';
}
function renderSellerTickets(){sellerTickets.innerHTML=(sellerBoletas.length?'<div class="card p-2 mb-3"><div class="d-grid gap-2"><button class="btn btn-outline-primary" onclick="compradorMultiple(\'.seller-ticket-check\',loadSellerPortal)">Asignar comprador a seleccionadas</button><button class="btn btn-success" onclick="pagarMultiple(\'.seller-ticket-check\',loadSellerPortal)">Marcar seleccionadas pagadas</button><button class="btn btn-outline-danger" onclick="borrarCompradorMultiple(\'.seller-ticket-check\',loadSellerPortal)">Borrar comprador</button></div></div>':'')+(sellerBoletas.map(sellerTicketCard).join("")||'<div class="alert alert-info">No tienes boletas asignadas.</div>');}
function mostrarMisBoletas(){sellerTickets.classList.remove("d-none");document.querySelector("#generalSales")?.classList.add("d-none");sellerTicketResult.innerHTML="";cerrarScannerVendedor();}
async function mostrarVentasGenerales(){cerrarScannerVendedor();sellerTickets.classList.add("d-none");sellerTicketResult.innerHTML="";const box=document.querySelector("#generalSales");box.classList.remove("d-none");box.innerHTML='<div class="text-center p-3">Cargando...</div>';const {data,error}=await sb.rpc("resumen_general_ventas");if(error||!data?.length){box.innerHTML='<div class="alert alert-danger">No se pudo cargar el resumen general.</div>';return;}const x=data[0];box.innerHTML='<div class="card shadow-sm p-3"><h5 class="mb-3">📊 Ventas generales</h5><div class="row g-2 text-center"><div class="col-6"><div class="border rounded p-3"><small class="text-muted d-block">Boletas pagadas</small><b class="fs-3">'+x.pagadas+'</b></div></div><div class="col-6"><div class="border rounded p-3"><small class="text-muted d-block">Monto vendido</small><b class="fs-5">RD$ '+Number(x.monto_vendido||0).toLocaleString()+'</b></div></div><div class="col-6"><div class="border rounded p-3"><small class="text-muted d-block">Asignadas pendientes</small><b class="fs-3">'+x.asignadas+'</b></div></div><div class="col-6"><div class="border rounded p-3"><small class="text-muted d-block">Disponibles</small><b class="fs-3">'+x.disponibles+'</b></div></div></div><div class="small text-muted mt-3">Resumen general del evento. No muestra datos privados ni boletas de otros vendedores.</div></div>'}
async function sellerEditar(id){
 const x=sellerBoletas.find(b=>b.id===id);
 if(!x)return;
 const guardado=await registrarComprador(x.id,x.numero,x.vendida_a||"",x.area_pastoral_comprador||"");
 if(!guardado)return;
 await loadSellerPortal();
 const panel=document.querySelector("#sellerTicketResult");
 if(panel && panel.innerHTML.includes("Boleta #"+x.numero)){
   await buscarBoletaVendedor(x.numero);
 }
}
async function sellerPagar(id,numero){await marcarPagada(id,numero);await loadSellerPortal();}
async function buscarBoletaVendedor(numero,codigoQr){const raw=(numero??document.querySelector("#sellerNumeroBuscar")?.value??"").toString().trim();if(!raw&&!codigoQr){alert("Escribe el número de la boleta.");return;}const {data,error}=await sb.rpc("consultar_boleta_vendedor",{p_numero:raw||null,p_codigo_qr:codigoQr||null});const box=document.querySelector("#sellerTicketResult");const x=data?.[0];if(error||!x){box.innerHTML='<div class="alert alert-warning">No se encontró la boleta.</div>';return;}document.querySelector("#sellerTickets")?.classList.add("d-none");document.querySelector("#generalSales")?.classList.add("d-none");const gestion=x.es_mia&&x.estado==="ASIGNADA"?'<div class="d-grid gap-2 mt-3"><button class="btn btn-outline-primary" onclick="sellerEditar('+x.id+')">Registrar / editar comprador</button><button class="btn btn-success" onclick="sellerPagar('+x.id+',\''+x.numero+'\')">Marcar pagada</button>'+(x.vendida_a?'<button class="btn btn-outline-danger" onclick="borrarComprador('+x.id+',\''+x.numero+'\',loadSellerPortal)">Borrar comprador</button>':'')+'</div>':'<div class="alert alert-light border mt-3 mb-0">'+(x.es_mia?'Esta boleta no está disponible para gestión en su estado actual.':'Consulta solamente: esta boleta no está asignada a ti.')+'</div>';box.innerHTML='<div class="card p-3 shadow-sm"><div class="d-flex justify-content-between"><b class="fs-4">Boleta #'+x.numero+'</b><span class="badge text-bg-secondary">'+x.estado+'</span></div><hr><div><b>Vendedor:</b> '+(x.vendedor_nombre||"Sin asignar")+'</div>'+(x.es_mia?'<div><b>Comprador:</b> '+(x.vendida_a||"Sin registrar")+'</div><div><b>Área:</b> '+(x.area_pastoral_comprador||"Sin registrar")+'</div>':'')+'<div><b>Precio:</b> RD$ '+Number(x.precio||0).toLocaleString()+'</div>'+gestion+'</div>';if(document.querySelector("#sellerNumeroBuscar"))document.querySelector("#sellerNumeroBuscar").value=x.numero;}
async function iniciarScannerVendedor(){
 sellerTickets.classList.add("d-none");sellerTicketResult.innerHTML="";sellerScan.classList.remove("d-none");
 if(!window.Html5Qrcode){sellerTicketResult.innerHTML='<div class="alert alert-danger">No se pudo cargar el lector QR.</div>';return;}
 sellerScanner=new Html5Qrcode("reader");
 try{await sellerScanner.start({facingMode:"environment"},{fps:10,qrbox:{width:250,height:250}},async codigo=>{await cerrarScannerVendedor();await buscarBoletaVendedor(null,codigo);});}
 catch(e){sellerTicketResult.innerHTML='<div class="alert alert-warning">No se pudo abrir la cámara. Verifica el permiso del navegador.</div>';cerrarScannerVendedor();}
}
async function cerrarScannerVendedor(){if(sellerScanner){try{await sellerScanner.stop();}catch(e){}try{await sellerScanner.clear();}catch(e){}sellerScanner=null;}document.querySelector("#sellerScan")?.classList.add("d-none");}

let adminScanner=null;
async function buscarBoletaAdmin(numeroManual){
 const input=document.querySelector("#adminNumero");
 const raw=(numeroManual??input?.value??"").toString().trim();
 if(!raw){alert("Escribe el número de la boleta.");return;}
 const numero=/^\d+$/.test(raw)?raw.padStart(4,"0"):raw;
 const {data:b,error}=await sb.from("boletas").select("id,numero,codigo_qr,estado,vendedor_id,vendida_a,area_pastoral_comprador,precio").eq("numero",numero).maybeSingle();
 const box=document.querySelector("#adminScanResult");
 if(error||!b){box.innerHTML='<div class="alert alert-warning">No se encontró la boleta #'+numero+'.</div>';return;}
 const {data:v}=b.vendedor_id?await sb.from("vendedores").select("nombre").eq("id",b.vendedor_id).maybeSingle():{data:null};
 box.innerHTML='<div class="card p-3 shadow-sm"><div class="d-flex justify-content-between align-items-center"><b class="fs-4">Boleta #'+b.numero+'</b><span class="badge text-bg-secondary">'+b.estado+'</span></div><hr><div><b>Vendedor:</b> '+(v?.nombre||"Sin asignar")+'</div><div><b>Comprador:</b> '+(b.vendida_a||"Sin registrar")+'</div><div><b>Área:</b> '+(b.area_pastoral_comprador||"Sin registrar")+'</div><div><b>Precio:</b> RD$ '+Number(b.precio||0).toLocaleString()+'</div><div class="d-grid gap-2 mt-3"><a class="btn btn-outline-primary" href="/boletas">Gestionar en Boletas</a></div></div>';
 if(input)input.value=b.numero;
}
async function iniciarScannerAdmin(){
 const panel=document.querySelector("#adminScanPanel");panel.classList.remove("d-none");
 if(!window.Html5Qrcode){adminScanResult.innerHTML='<div class="alert alert-danger">No se pudo cargar el lector QR.</div>';return;}
 adminScanner=new Html5Qrcode("adminReader");
 try{await adminScanner.start({facingMode:"environment"},{fps:10,qrbox:{width:250,height:250}},async codigo=>{await cerrarScannerAdmin();const {data:b}=await sb.from("boletas").select("numero").eq("codigo_qr",codigo).maybeSingle();if(!b){adminScanResult.innerHTML='<div class="alert alert-danger">QR no reconocido.</div>';return;}await buscarBoletaAdmin(b.numero);});}
 catch(e){adminScanResult.innerHTML='<div class="alert alert-warning">No se pudo abrir la cámara. Verifica el permiso del navegador.</div>';await cerrarScannerAdmin();}
}
async function cerrarScannerAdmin(){if(adminScanner){try{await adminScanner.stop();}catch(e){}try{await adminScanner.clear();}catch(e){}adminScanner=null;}document.querySelector("#adminScanPanel")?.classList.add("d-none");}


let donationItems=[], donationHistory=[], donationProfile=null;
const donationRubros={
  AQ:"Alquileres",
  BL:"Bebidas",
  CN:"Carnes",
  DR:"Desechables",
  VC:"Condimentos",
  VT:"Víveres",
  OTROS:"Otros"
};

async function loadDonaciones(){
  const {data:{user}}=await sb.auth.getUser();
  const [{data:items,error:itemsError},{data:hist,error:histError},{data:perfil}]=await Promise.all([
    sb.from("donacion_articulos").select("id,codigo_rubro,rubro,articulo,cantidad_necesaria,precio_unitario,costo_total").eq("activo",true).order("codigo_rubro").order("articulo"),
    sb.rpc("listar_donaciones"),
    sb.from("perfiles").select("nombre,rol").eq("user_id",user?.id).maybeSingle()
  ]);
  donationProfile=perfil||null;
  if(itemsError){document.querySelector("#donationApp")?.replaceChildren(document.createTextNode(itemsError.message));return;}
  donationItems=items||[];
  donationHistory=hist||[];
  const gestor=document.querySelector("#dnGestionadoPor");
  if(gestor && !gestor.value) gestor.value=donationProfile?.nombre||"";

  const rubros=[...new Set(donationItems.map(x=>x.codigo_rubro))];
  const sel=document.querySelector("#dnRubro");
  if(sel) sel.innerHTML=rubros.map(r=>'<option value="'+r+'">'+r+' - '+(donationRubros[r]||donationItems.find(x=>x.codigo_rubro===r)?.rubro||r)+'</option>').join("");
  const filtro=document.querySelector("#dnFiltroRubro");
  if(filtro) filtro.innerHTML='<option value="">Todos los rubros</option>'+rubros.map(r=>'<option value="'+r+'">'+r+' - '+(donationRubros[r]||donationItems.find(x=>x.codigo_rubro===r)?.rubro||r)+'</option>').join("");

  filtrarArticulosDonacion();
  actualizarCamposDonacion();
  renderDonaciones();
}

function filtrarArticulosDonacion(){
  const rubro=document.querySelector("#dnRubro")?.value;
  const art=document.querySelector("#dnArticulo");
  if(!art)return;
  const lista=donationItems.filter(x=>x.codigo_rubro===rubro);
  art.innerHTML=lista.map(x=>'<option value="'+x.id+'">'+x.articulo+'</option>').join("");
  actualizarInfoArticuloDonacion();
}

function articuloDonacionSeleccionado(){
  const id=Number(document.querySelector("#dnArticulo")?.value);
  return donationItems.find(x=>x.id===id);
}

function actualizarInfoArticuloDonacion(){
  const x=articuloDonacionSeleccionado();
  const box=document.querySelector("#dnArticuloInfo");
  if(!box)return;
  if(!x){box.textContent="Selecciona un artículo.";return;}
  box.innerHTML='<b>'+x.articulo+'</b><br><span class="small text-muted">Necesidad estimada: '+Number(x.cantidad_necesaria||0).toLocaleString()+' · Precio unitario: RD$ '+Number(x.precio_unitario||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+' · Costo estimado total: <b>RD$ '+Number(x.costo_total||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+'</b></span>';
  actualizarCamposDonacion();
}

function actualizarCamposDonacion(){
  const tipo=document.querySelector("#dnTipo")?.value;
  document.querySelector("#dnCantidadWrap")?.classList.toggle("d-none",tipo!=="ARTICULO");
  document.querySelector("#dnMontoWrap")?.classList.toggle("d-none",tipo!=="APORTE_ECONOMICO");
  document.querySelector("#dnMedioWrap")?.classList.toggle("d-none",!["COSTEA_TOTAL","APORTE_ECONOMICO"].includes(tipo));
  const x=articuloDonacionSeleccionado();
  const box=document.querySelector("#dnArticuloInfo");
  if(tipo==="COSTEA_TOTAL"&&x&&box){
    box.innerHTML='<b>'+x.articulo+'</b><br><span class="small">El bienhechor cubrirá el costo estimado total de <b>RD$ '+Number(x.costo_total||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+'</b>.</span>';
  } else if(x&&box){
    box.innerHTML='<b>'+x.articulo+'</b><br><span class="small text-muted">Necesidad estimada: '+Number(x.cantidad_necesaria||0).toLocaleString()+' · Precio unitario: RD$ '+Number(x.precio_unitario||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+' · Costo estimado total: <b>RD$ '+Number(x.costo_total||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+'</b></span>';
  }
}


function telefonoWhatsAppRD(valor){
  let n=(valor||"").replace(/\D/g,"");
  if(n.length===10)n="1"+n;
  return n;
}
function mensajeAgradecimientoDonacion(nombre,articulo){
  return "¡Muchas gracias, "+nombre+"! 🙏\n\nAgradecemos de corazón tu aporte para San Compartiendo 2026. Tu generosidad con "+articulo+" nos ayuda a hacer posible esta actividad.\n\nQue Dios bendiga tu solidaridad y tu apoyo.\n\nSalesianos · Oratorio Centro Juvenil Hogar Escuela";
}
function abrirWhatsAppAgradecimiento(nombre,telefono,articulo){
  const n=telefonoWhatsAppRD(telefono);
  if(!n){alert("Esta donación no tiene un teléfono registrado.");return;}
  const url="https://wa.me/"+n+"?text="+encodeURIComponent(mensajeAgradecimientoDonacion(nombre,articulo));
  window.open(url,"_blank","noopener");
}
function mostrarAgradecimientoDonacion(nombre,telefono,articulo){
  const box=document.querySelector("#dnShareResult");
  if(!box)return;
  if(!telefono){box.innerHTML='<div class="alert alert-success mt-2 mb-0"><b>Donación registrada.</b><div class="small mt-1">Agrega un teléfono al bienhechor para enviarle el agradecimiento por WhatsApp.</div></div>';return;}
  box.innerHTML='<div class="card border-0 shadow-sm mt-2"><div class="card-body text-center"><div class="fs-1">🙏</div><h5 class="mb-1">¡Gracias, '+nombre+'!</h5><p class="mb-3">Tu aporte para <b>San Compartiendo 2026</b> hace posible esta actividad.</p><button class="btn btn-success w-100" onclick="abrirWhatsAppAgradecimiento('+JSON.stringify(nombre)+','+JSON.stringify(telefono)+','+JSON.stringify(articulo)+')">💬 Compartir agradecimiento por WhatsApp</button></div></div>';
}

async function registrarDonacion(){
  const nombre=document.querySelector("#dnNombre")?.value.trim();
  const telefono=document.querySelector("#dnTelefono")?.value.trim();
  const observacion=document.querySelector("#dnObs")?.value.trim();
  const articulo=articuloDonacionSeleccionado();
  const tipo=document.querySelector("#dnTipo")?.value;
  const cantidad=Number(document.querySelector("#dnCantidad")?.value||0);
  const monto=Number(document.querySelector("#dnMonto")?.value||0);
  const medio=document.querySelector("#dnMedio")?.value||null;
  const gestionadoPor=document.querySelector("#dnGestionadoPor")?.value.trim();

  if(!nombre){alert("Escribe el nombre del bienhechor.");return;}
  if(!articulo){alert("Selecciona un artículo.");return;}
  if(tipo==="ARTICULO"&&cantidad<=0){alert("Indica la cantidad que llevará.");return;}
  if(tipo==="APORTE_ECONOMICO"&&monto<=0){alert("Indica el monto económico.");return;}
  if(["COSTEA_TOTAL","APORTE_ECONOMICO"].includes(tipo)&&!medio){alert("Indica si será transferencia bancaria o efectivo.");return;}
  if(!gestionadoPor){alert("Indica quién gestionó la donación.");return;}

  let detalle="";
  if(tipo==="ARTICULO") detalle=cantidad+" unidad(es) de "+articulo.articulo;
  if(tipo==="COSTEA_TOTAL") detalle="costeará el total de "+articulo.articulo+" (RD$ "+Number(articulo.costo_total||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+")";
  if(tipo==="APORTE_ECONOMICO") detalle="aportará RD$ "+monto.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+" para "+articulo.articulo;
  if(["COSTEA_TOTAL","APORTE_ECONOMICO"].includes(tipo)) detalle+=" mediante "+(medio==="TRANSFERENCIA"?"transferencia bancaria":"efectivo");

  if(!confirm(nombre+" "+detalle+".\n\n¿Confirmas esta donación?"))return;

  const {data,error}=await sb.rpc("registrar_donacion",{
    p_bienhechor:nombre,
    p_telefono:telefono||null,
    p_observacion:observacion||null,
    p_articulo_id:articulo.id,
    p_tipo_aporte:tipo,
    p_cantidad:tipo==="ARTICULO"?cantidad:null,
    p_monto:tipo==="APORTE_ECONOMICO"?monto:null,
    p_medio_entrega:["COSTEA_TOTAL","APORTE_ECONOMICO"].includes(tipo)?medio:null,
    p_gestionado_por:gestionadoPor
  });
  if(error){alert("No se pudo registrar: "+error.message);return;}
  if(data){
    const agradecer={nombre,telefono,articulo:articulo.articulo};
    document.querySelector("#dnNombre").value="";
    document.querySelector("#dnTelefono").value="";
    document.querySelector("#dnObs").value="";
    document.querySelector("#dnCantidad").value="";
    document.querySelector("#dnMonto").value="";
    document.querySelector("#dnGestionadoPor").value=donationProfile?.nombre||"";
    alert("Donación registrada correctamente. Queda pendiente de confirmación y recepción por administración.");
    await loadDonaciones();
    mostrarAgradecimientoDonacion(agradecer.nombre,agradecer.telefono,agradecer.articulo);
  }
}

async function confirmarDonacionAdmin(id){if(!confirm("¿Confirmar esta donación?"))return;const {data,error}=await sb.rpc("admin_confirmar_donacion",{p_donacion_id:id});if(error){alert(error.message);return;}if(data){alert("Donación confirmada.");await loadDonaciones();}}
async function recibirDonacionAdmin(id){if(!confirm("¿Confirmar que esta donación ya fue recibida?"))return;const {data,error}=await sb.rpc("admin_marcar_donacion_recibida",{p_donacion_id:id});if(error){alert(error.message);return;}if(data){alert("Donación marcada como recibida.");await loadDonaciones();}}

function renderDonaciones(){
  if(!donationItems.length)return;
  const filtro=document.querySelector("#dnFiltroRubro")?.value||"";
  const items=filtro?donationItems.filter(x=>x.codigo_rubro===filtro):donationItems;
  const hist=filtro?donationHistory.filter(x=>x.codigo_rubro===filtro):donationHistory;

  const comprometidoTotal=donationHistory.reduce((s,h)=>{
    if(h.tipo_aporte==="COSTEA_TOTAL") return s+Number(h.costo_total||0);
    if(h.tipo_aporte==="APORTE_ECONOMICO") return s+Number(h.monto||0);
    if(h.tipo_aporte==="ARTICULO"){
      const item=donationItems.find(x=>x.id===h.articulo_id);
      return s+(Number(h.cantidad||0)*Number(item?.precio_unitario||0));
    }
    return s;
  },0);
  const presupuesto=donationItems.reduce((s,x)=>s+Number(x.costo_total||0),0);
  const bienhechores=new Set(donationHistory.map(x=>(x.bienhechor||"").trim().toLowerCase()).filter(Boolean)).size;
  const kpis=document.querySelector("#donationKpis");
  if(kpis) kpis.innerHTML=[
    ["Artículos",donationItems.length],
    ["Bienhechores",bienhechores],
    ["Comprometido","RD$ "+comprometidoTotal.toLocaleString(undefined,{maximumFractionDigits:2})],
    ["Presupuesto","RD$ "+presupuesto.toLocaleString(undefined,{maximumFractionDigits:2})],
    ["Confirmadas",donationHistory.filter(x=>x.confirmada).length],
    ["Recibidas",donationHistory.filter(x=>x.recibida).length]
  ].map(x=>'<div class="col-6 col-lg-3"><div class="card kpi p-3 text-center"><small class="text-muted">'+x[0]+'</small><b class="fs-5">'+x[1]+'</b></div></div>').join("");

  const prog=document.querySelector("#donationProgress");
  if(prog) prog.innerHTML=items.map(x=>{
    const hs=donationHistory.filter(h=>h.articulo_id===x.id);
    const completo=hs.some(h=>h.tipo_aporte==="COSTEA_TOTAL");
    const cantidad=hs.reduce((s,h)=>s+(h.tipo_aporte==="ARTICULO"?Number(h.cantidad||0):0),0);
    const efectivo=hs.reduce((s,h)=>s+(h.tipo_aporte==="APORTE_ECONOMICO"?Number(h.monto||0):0),0);
    const valorArticulo=cantidad*Number(x.precio_unitario||0);
    const cubierto=completo?Number(x.costo_total||0):Math.min(Number(x.costo_total||0),valorArticulo+efectivo);
    const pct=Number(x.costo_total)>0?Math.min(100,Math.round(cubierto/Number(x.costo_total)*100)):0;
    return '<div class="border rounded p-3 mb-2"><div class="d-flex justify-content-between gap-2"><div><b>'+x.articulo+'</b><div class="small text-muted">'+x.codigo_rubro+' · Necesario: '+Number(x.cantidad_necesaria||0).toLocaleString()+'</div></div><b>'+pct+'%</b></div><div class="progress my-2" style="height:8px"><div class="progress-bar" style="width:'+pct+'%"></div></div><div class="small">En artículos: '+cantidad.toLocaleString()+' · En efectivo: RD$ '+efectivo.toLocaleString(undefined,{maximumFractionDigits:2})+(completo?' · <b>Costo total cubierto</b>':'')+'</div></div>';
  }).join("")||'<div class="text-muted">No hay artículos para este rubro.</div>';

  const history=document.querySelector("#donationHistory");
  if(history) history.innerHTML=hist.map(h=>{
    const tipo=h.tipo_aporte==="ARTICULO"?"Llevará artículo":h.tipo_aporte==="COSTEA_TOTAL"?"Costea total":"Aporte económico";
    const valor=h.tipo_aporte==="ARTICULO"?(Number(h.cantidad||0)+" unidad(es)"):h.tipo_aporte==="COSTEA_TOTAL"?("RD$ "+Number(h.costo_total||0).toLocaleString(undefined,{maximumFractionDigits:2})):("RD$ "+Number(h.monto||0).toLocaleString(undefined,{maximumFractionDigits:2}));
    const fecha=new Date(h.creado_en).toLocaleString();
    const estado=h.recibida?'<span class="badge text-bg-success">RECIBIDA</span>':h.confirmada?'<span class="badge text-bg-primary">CONFIRMADA</span>':'<span class="badge text-bg-warning">PENDIENTE</span>';
    const medio=h.medio_entrega?'<div class="small"><b>Entrega:</b> '+(h.medio_entrega==="TRANSFERENCIA"?"Transferencia bancaria":"Efectivo")+'</div>':'';
    const acciones=donationProfile?.rol==="ADMIN"?'<div class="d-flex gap-2 mt-2">'+(!h.confirmada?'<button class="btn btn-sm btn-outline-primary" onclick="confirmarDonacionAdmin('+h.donacion_id+')">Confirmar</button>':'')+(!h.recibida?'<button class="btn btn-sm btn-success" onclick="recibirDonacionAdmin('+h.donacion_id+')">Marcar recibida</button>':'')+'</div>':'';
    return '<div class="border rounded p-3 mb-2"><div class="d-flex justify-content-between gap-2"><div><b>'+h.bienhechor+'</b><div class="small text-muted">'+(h.telefono||"Sin teléfono")+'</div></div><div class="text-end"><span class="badge text-bg-secondary">'+h.codigo_rubro+'</span><div class="mt-1">'+estado+'</div></div></div><div class="mt-2"><b>'+h.articulo+'</b> · '+tipo+' · '+valor+'</div>'+medio+'<div class="small"><b>Gestionado por:</b> '+(h.gestionado_por||h.vendedor_nombre||"Sin registrar")+'</div><div class="small text-muted mt-1">Registrado '+fecha+'</div>'+(h.observacion?'<div class="small mt-1">'+h.observacion+'</div>':'')+acciones+'</div>';
  }).join("")||'<div class="text-muted">Todavía no hay donaciones registradas.</div>';
}


async function loadEjecutivo(){
  const [{data:t,error:e1},{data:s,error:e2}]=await Promise.all([
    sb.rpc("resumen_ventas_ejecutivo"),
    sb.rpc("resumen_ventas_por_vendedor")
  ]);
  const k=document.querySelector("#execKpis");
  const box=document.querySelector("#execSales");
  if(e1||e2){if(box)box.innerHTML='<div class="alert alert-danger">No se pudo cargar el resumen ejecutivo.</div>';return;}
  const x=t?.[0]||{};
  if(k)k.innerHTML=[
    ["Total boletas",x.total_boletas||0],
    ["Asignadas",x.asignadas||0],
    ["Pagadas",x.pagadas||0],
    ["Disponibles",x.disponibles||0],
    ["Entradas",x.utilizadas||0],
    ["Vendido","RD$ "+Number(x.monto_vendido||0).toLocaleString()]
  ].map(v=>'<div class="col-6 col-lg-4"><div class="card kpi p-3 text-center"><small class="text-muted">'+v[0]+'</small><b class="fs-4">'+v[1]+'</b></div></div>').join("");

  if(box)box.innerHTML=(s||[]).map(v=>'<div class="border rounded p-3 mb-2"><div class="d-flex justify-content-between"><b>'+v.vendedor_nombre+'</b><b>RD$ '+Number(v.monto_vendido||0).toLocaleString()+'</b></div><div class="row g-2 text-center mt-1"><div class="col-4"><small class="text-muted d-block">Asignadas</small><b>'+v.asignadas+'</b></div><div class="col-4"><small class="text-muted d-block">Pagadas</small><b>'+v.pagadas+'</b></div><div class="col-4"><small class="text-muted d-block">Pendientes</small><b>'+v.pendientes+'</b></div></div></div>').join("")||'<div class="text-muted">No hay vendedores activos.</div>';
}
