// StudySchool — autenticação e sincronização com Supabase.
const $ = (id) => document.getElementById(id);
const supabaseClient = window.supabase.createClient(
  window.STUDYSCHOOL_SUPABASE_URL,
  window.STUDYSCHOOL_SUPABASE_ANON_KEY
);
let currentUser = null;
let authMode = "login";
let data = { schedules: [], tasks: [], goals: [], notes: [] };
let calendarDate = new Date();
let selectedCalendarDate = dateKey(new Date());
let timerSeconds = 25 * 60;
let timerRemaining = timerSeconds;
let timerInterval = null;
let saveTimeout = null;
let isLoadingCloudData = false;
const STORAGE_PREFIX = "studyschool_";

function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function uid() { return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random())); }
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function showApp(show) {
  $("auth").classList.toggle("hidden", show);
  $("app").classList.toggle("hidden", !show);
}
function setMessage(text, error = false) {
  $("authMessage").textContent = text;
  $("authMessage").style.color = error ? "#d34c60" : "#39865a";
}
function setAuthMode(mode) {
  authMode = mode;
  const registering = mode === "register";
  $("loginTab").classList.toggle("active", !registering);
  $("registerTab").classList.toggle("active", registering);
  $("nameField").classList.toggle("hidden", !registering);
  $("studentName").required = registering;
  $("authSubmit").textContent = registering ? "Criar minha conta" : "Entrar na plataforma";
  setMessage("");
}
$("loginTab").addEventListener("click", () => setAuthMode("login"));
$("registerTab").addEventListener("click", () => setAuthMode("register"));

$("authForm").addEventListener("submit", async event => {
  event.preventDefault();
  const email = $("email").value.trim().toLowerCase();
  const password = $("password").value;
  const name = $("studentName").value.trim();
  if (password.length < 6) return setMessage("A senha precisa ter pelo menos 6 caracteres.", true);

  $("authSubmit").disabled = true;
  $("authSubmit").textContent = "Aguarde...";
  try {
    if (authMode === "register") {
      if (!name) return setMessage("Digite seu nome completo.", true);
      const { error } = await supabaseClient.auth.signUp({
        email, password, options: { data: { full_name: name } }
      });
      if (error) throw error;
      setMessage("Cadastro enviado! Se a confirmação de e-mail estiver ativa, confirme seu e-mail para entrar.");
    } else {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (error) {
    setMessage(error.message || "Não foi possível autenticar. Confira os dados e tente novamente.", true);
  } finally {
    $("authSubmit").disabled = false;
    $("authSubmit").textContent = authMode === "register" ? "Criar minha conta" : "Entrar na plataforma";
  }
});

async function enterApp(user) {
  currentUser = user;
  const name = user.user_metadata?.full_name || user.email?.split("@")[0] || "Estudante";
  $("welcomeName").textContent = name;
  $("avatar").textContent = (name.trim()[0] || "E").toUpperCase();
  showApp(true);
  await loadData();
}
async function loadData() {
  if (!currentUser) return;
  isLoadingCloudData = true;
  try {
    const { data: row, error } = await supabaseClient
      .from("studyschool_data")
      .select("content")
      .eq("user_id", currentUser.id)
      .maybeSingle();
    if (error) throw error;
    const saved = row?.content || {};
    data = {
      schedules: Array.isArray(saved.schedules) ? saved.schedules : [],
      tasks: Array.isArray(saved.tasks) ? saved.tasks : [],
      goals: Array.isArray(saved.goals) ? saved.goals : [],
      notes: Array.isArray(saved.notes) ? saved.notes : []
    };
    renderAll();
  } catch (error) {
    console.error(error);
    alert("Não foi possível carregar seus dados na nuvem. Confira a tabela e as políticas RLS do Supabase.");
  } finally {
    isLoadingCloudData = false;
  }
}
async function saveData() {
  if (!currentUser || isLoadingCloudData) return;
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(async () => {
    const snapshot = JSON.parse(JSON.stringify(data));
    const { error } = await supabaseClient.from("studyschool_data").upsert({
      user_id: currentUser.id,
      content: snapshot,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (error) {
      console.error(error);
      alert("Não foi possível salvar na nuvem. Verifique sua conexão e as configurações do Supabase.");
    }
  }, 450);
}
function requireUser() {
  if (!currentUser) { alert("Entre na sua conta para continuar."); return false; }
  return true;
}

supabaseClient.auth.onAuthStateChange((event, session) => {
  if (session?.user) {
    if (!currentUser || currentUser.id !== session.user.id) {
      setTimeout(() => enterApp(session.user), 0);
    }
  } else {
    currentUser = null;
    showApp(false);
  }
});
(async () => {
  const { data: { session }, error } = await supabaseClient.auth.getSession();
  if (error) console.error(error);
  if (session?.user) await enterApp(session.user);
})();
$("logoutBtn").addEventListener("click", async () => {
  stopTimer();
  await supabaseClient.auth.signOut();
  currentUser = null;
  showApp(false);
  $("authForm").reset();
  setAuthMode("login");
});

function renderAll() {
  renderSchedules(); renderTasks(); renderGoals(); renderNotes(); renderCalendar(); updateProgress();
}
const days = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];
$("scheduleForm").addEventListener("submit", event => {
  event.preventDefault(); if (!requireUser()) return;
  data.schedules.push({ id: uid(), subject: $("subject").value.trim(), color: $("subjectColor").value, day: $("scheduleDay").value, time: $("scheduleTime").value });
  saveData(); $("scheduleForm").reset(); $("subjectColor").value = "#8061e8"; renderSchedules();
});
function renderSchedules() {
  const container = $("scheduleList"); container.replaceChildren();
  if (!data.schedules.length) return container.innerHTML = '<p class="empty">Seu cronograma aparecerá aqui.</p>';
  days.forEach(day => {
    const items = data.schedules.filter(item => item.day === day).sort((a,b) => a.time.localeCompare(b.time));
    if (!items.length) return;
    const heading = document.createElement("h3"); heading.className = "day-heading"; heading.textContent = day; container.appendChild(heading);
    items.forEach(item => {
      const row = document.createElement("div"); row.className = "schedule-item";
      const info = document.createElement("div"); info.className = "item-info subject-info";
      const dot = document.createElement("span"); dot.className = "subject-dot"; dot.style.background = item.color || "#8061e8";
      const title = document.createElement("strong"); title.textContent = item.subject;
      const time = document.createElement("small"); time.textContent = "Horário: " + item.time;
      info.append(dot, title, time);
      const remove = makeDeleteButton(() => { data.schedules = data.schedules.filter(x => x.id !== item.id); saveData(); renderSchedules(); });
      row.append(info, remove); container.appendChild(row);
    });
  });
}
$("taskForm").addEventListener("submit", event => {
  event.preventDefault(); if (!requireUser()) return;
  data.tasks.push({ id: uid(), title: $("taskTitle").value.trim(), date: $("taskDate").value, completed: false });
  saveData(); $("taskForm").reset(); renderTasks(); renderCalendar(); updateProgress();
});
function renderTasks() {
  const container = $("taskList"); container.replaceChildren();
  if (!data.tasks.length) return container.innerHTML = '<p class="empty">Você ainda não possui tarefas.</p>';
  [...data.tasks].sort((a,b) => a.date.localeCompare(b.date)).forEach(task => {
    const row = document.createElement("div"); row.className = "task-item";
    const info = document.createElement("div"); info.className = "item-info";
    const title = document.createElement("strong"); title.textContent = task.title; if (task.completed) title.classList.add("done");
    const date = document.createElement("small"); date.textContent = "Entrega: " + task.date.split("-").reverse().join("/");
    info.append(title, date);
    const actions = document.createElement("div"); actions.className = "item-actions";
    const label = document.createElement("label"); label.className = "check-label";
    const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = task.completed; checkbox.setAttribute("aria-label", "Marcar tarefa como concluída");
    checkbox.addEventListener("change", () => { task.completed = checkbox.checked; saveData(); renderTasks(); updateProgress(); });
    label.append(checkbox, document.createTextNode("Concluída"));
    actions.append(label, makeDeleteButton(() => { data.tasks = data.tasks.filter(x => x.id !== task.id); saveData(); renderTasks(); renderCalendar(); updateProgress(); }));
    row.append(info, actions); container.appendChild(row);
  });
}
function makeDeleteButton(callback) {
  const button = document.createElement("button"); button.className = "delete-btn"; button.type = "button"; button.textContent = "Excluir"; button.addEventListener("click", callback); return button;
}
$("goalForm").addEventListener("submit", event => {
  event.preventDefault(); if (!requireUser()) return;
  data.goals.push({ id: uid(), title: $("goalTitle").value.trim(), target: Number($("goalTarget").value), progress: 0 });
  saveData(); $("goalForm").reset(); $("goalTarget").value = 5; renderGoals(); updateProgress();
});
function renderGoals() {
  const container = $("goalList"); container.replaceChildren();
  if (!data.goals.length) return container.innerHTML = '<p class="empty">Suas metas aparecerão aqui.</p>';
  data.goals.forEach(goal => {
    const card = document.createElement("article"); card.className = "goal-item";
    const top = document.createElement("div"); top.className = "goal-top";
    const title = document.createElement("strong"); title.textContent = goal.title;
    const count = document.createElement("span"); count.textContent = `${goal.progress}/${goal.target}`;
    top.append(title, count);
    const track = document.createElement("div"); track.className = "goal-track";
    const fill = document.createElement("div"); fill.className = "goal-fill"; fill.style.width = Math.min(100, goal.progress / goal.target * 100) + "%"; track.appendChild(fill);
    const actions = document.createElement("div"); actions.className = "goal-actions";
    const add = document.createElement("button"); add.className = "secondary-btn"; add.textContent = "+1 progresso"; add.disabled = goal.progress >= goal.target;
    add.addEventListener("click", () => { goal.progress = Math.min(goal.target, goal.progress + 1); saveData(); renderGoals(); updateProgress(); });
    const remove = makeDeleteButton(() => { data.goals = data.goals.filter(x => x.id !== goal.id); saveData(); renderGoals(); updateProgress(); });
    actions.append(add, remove); card.append(top, track, actions); container.appendChild(card);
  });
}
$("noteForm").addEventListener("submit", event => {
  event.preventDefault(); if (!requireUser()) return;
  data.notes.unshift({ id: uid(), subject: $("noteSubject").value.trim(), content: $("noteContent").value.trim(), createdAt: new Date().toISOString() });
  saveData(); $("noteForm").reset(); renderNotes();
});
function renderNotes() {
  const container = $("noteList"); container.replaceChildren();
  if (!data.notes.length) return container.innerHTML = '<p class="empty">Suas anotações aparecerão aqui.</p>';
  data.notes.forEach(note => {
    const card = document.createElement("article"); card.className = "note-card";
    const head = document.createElement("div"); head.className = "note-head";
    const subject = document.createElement("strong"); subject.textContent = note.subject;
    const date = document.createElement("small"); date.textContent = new Date(note.createdAt).toLocaleDateString("pt-BR");
    head.append(subject, date);
    const content = document.createElement("p"); content.textContent = note.content;
    card.append(head, content, makeDeleteButton(() => { data.notes = data.notes.filter(x => x.id !== note.id); saveData(); renderNotes(); }));
    container.appendChild(card);
  });
}
function renderCalendar() {
  const year = calendarDate.getFullYear(), month = calendarDate.getMonth();
  $("calendarMonth").textContent = calendarDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const firstDay = new Date(year, month, 1).getDay(), daysInMonth = new Date(year, month + 1, 0).getDate();
  const container = $("calendarDays"); container.replaceChildren();
  for (let i = 0; i < firstDay; i++) { const blank = document.createElement("span"); blank.className = "calendar-blank"; container.appendChild(blank); }
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day), key = dateKey(date);
    const button = document.createElement("button"); button.type = "button"; button.className = "calendar-day";
    if (key === dateKey(new Date())) button.classList.add("today");
    if (key === selectedCalendarDate) button.classList.add("selected");
    const number = document.createElement("span"); number.textContent = day; button.appendChild(number);
    if (data.tasks.some(task => task.date === key)) { const dot = document.createElement("i"); dot.className = "calendar-dot"; button.appendChild(dot); }
    button.addEventListener("click", () => { selectedCalendarDate = key; renderCalendar(); });
    container.appendChild(button);
  }
  const selected = data.tasks.filter(task => task.date === selectedCalendarDate);
  $("calendarSelected").textContent = selected.length ? `Tarefas em ${selectedCalendarDate.split("-").reverse().join("/")}: ` + selected.map(t => t.title).join(" • ") : `Nenhuma tarefa cadastrada em ${selectedCalendarDate.split("-").reverse().join("/")}.`;
}
$("prevMonth").addEventListener("click", () => { calendarDate.setMonth(calendarDate.getMonth() - 1); renderCalendar(); });
$("nextMonth").addEventListener("click", () => { calendarDate.setMonth(calendarDate.getMonth() + 1); renderCalendar(); });
function updateProgress() {
  const total = data.tasks.length, completed = data.tasks.filter(task => task.completed).length;
  const percent = total ? Math.round(completed / total * 100) : 0;
  $("totalTasks").textContent = total; $("completedTasks").textContent = completed;
  $("progressNumber").textContent = percent + "%"; $("progressBar").style.width = percent + "%";
  $("progressText").textContent = percent + "% concluído"; $("progressDetail").textContent = `${completed} de ${total} tarefas`;
  $("activeGoals").textContent = data.goals.filter(g => g.progress < g.target).length;
}

// Cronômetro Pomodoro
function updateTimerDisplay() {
  const minutes = Math.floor(timerRemaining / 60), seconds = timerRemaining % 60;
  $("timerDisplay").textContent = `${String(minutes).padStart(2,"0")}:${String(seconds).padStart(2,"0")}`;
}
function stopTimer() { if (timerInterval) clearInterval(timerInterval); timerInterval = null; $("timerStart").textContent = "▶ Iniciar"; }
function selectTimer(minutes) {
  stopTimer(); timerSeconds = minutes * 60; timerRemaining = timerSeconds; updateTimerDisplay();
  document.querySelectorAll(".preset").forEach(button => button.classList.toggle("active", Number(button.dataset.minutes) === minutes));
  $("timerMessage").textContent = "Pronto para começar?";
}
document.querySelectorAll(".preset").forEach(button => button.addEventListener("click", () => selectTimer(Number(button.dataset.minutes))));
$("timerStart").addEventListener("click", () => {
  if (timerInterval) { stopTimer(); return; }
  $("timerStart").textContent = "Ⅱ Pausar"; $("timerMessage").textContent = "Você está indo muito bem. Continue!";
  timerInterval = setInterval(() => {
    timerRemaining--; updateTimerDisplay();
    if (timerRemaining <= 0) { stopTimer(); $("timerMessage").textContent = "Tempo encerrado! Faça uma pausa. 🎉"; alert("Tempo encerrado!"); }
  }, 1000);
});
$("timerReset").addEventListener("click", () => { stopTimer(); timerRemaining = timerSeconds; updateTimerDisplay(); $("timerMessage").textContent = "Cronômetro reiniciado."; });

// Tema claro/escuro
function applyTheme(theme) {
  document.body.classList.toggle("dark", theme === "dark");
  $("themeBtn").textContent = theme === "dark" ? "☀️ Modo claro" : "🌙 Modo escuro";
  localStorage.setItem(STORAGE_PREFIX + "theme", theme);
}
$("themeBtn").addEventListener("click", () => applyTheme(document.body.classList.contains("dark") ? "light" : "dark"));
applyTheme(localStorage.getItem(STORAGE_PREFIX + "theme") || "light");

// Navegação lateral
document.querySelectorAll(".nav-link").forEach(link => link.addEventListener("click", () => {
  document.querySelectorAll(".nav-link").forEach(item => item.classList.remove("active"));
  link.classList.add("active");
}));
