// StudySchool — autenticação e sincronização com Supabase.
const $ = (id) => document.getElementById(id);
const supabaseClient = window.supabase.createClient(
  window.STUDYSCHOOL_SUPABASE_URL,
  window.STUDYSCHOOL_SUPABASE_ANON_KEY
);
let currentUser = null;
let authMode = "login";
let data = { schedules: [], tasks: [], goals: [], notes: [], quiz: { xp: 0, correct: 0, subjectStats: {}, answered: {} } };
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
      notes: Array.isArray(saved.notes) ? saved.notes : [],
      quiz: saved.quiz && typeof saved.quiz === "object" ? saved.quiz : { xp: 0, correct: 0, subjectStats: {}, answered: {} }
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
  renderSchedules(); renderTasks(); renderGoals(); renderNotes(); renderCalendar(); updateProgress(); renderQuizStats();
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


// Central de Questões — questões autorais em formato inspirado no ENEM.
const quizBank = [
 {subject:"Matemática",level:1,topic:"Porcentagem",q:"Uma biblioteca tinha 200 livros. Após uma campanha, recebeu 25% a mais. Quantos livros recebeu nessa campanha?",options:["25","40","50","75"],answer:2,explanation:"25% de 200 = 0,25 × 200 = 50 livros."},
 {subject:"Matemática",level:1,topic:"Proporção",q:"Uma receita para 4 pessoas usa 2 xícaras de arroz. Mantendo a proporção, quantas xícaras serão usadas para 8 pessoas?",options:["2","3","4","6"],answer:2,explanation:"Ao dobrar o número de pessoas, dobramos os ingredientes: 4 xícaras."},
 {subject:"Matemática",level:2,topic:"Funções",q:"Um serviço cobra R$ 8 de taxa fixa e R$ 3 por unidade utilizada. Qual expressão representa o custo C para x unidades?",options:["C=8x+3","C=3x+8","C=11x","C=x+24"],answer:1,explanation:"A taxa fixa é 8 e a parcela variável é 3x: C=3x+8."},
 {subject:"Matemática",level:3,topic:"Estatística",q:"Em um conjunto de dados, a média é muito afetada por um valor extremamente distante dos demais. Qual medida tende a ser mais robusta nesse caso?",options:["Moda","Mediana","Amplitude","Soma"],answer:1,explanation:"A mediana depende da posição central e é menos sensível a valores extremos."},
 {subject:"Português",level:1,topic:"Interpretação",q:"Em uma campanha que diz ‘Use água com consciência: cada gota conta’, predomina qual finalidade?",options:["Narrar uma aventura","Incentivar economia de água","Apresentar uma receita","Descrever uma paisagem"],answer:1,explanation:"O enunciado busca persuadir o público a economizar água."},
 {subject:"Português",level:2,topic:"Linguagem",q:"Em ‘A cidade acordou apressada’, qual recurso expressivo atribui uma característica humana à cidade?",options:["Metáfora","Personificação","Hipérbole","Antítese"],answer:1,explanation:"Personificação atribui ações ou características humanas a seres não humanos."},
 {subject:"Português",level:3,topic:"Argumentação",q:"Em um texto argumentativo, dados de uma pesquisa podem ser usados principalmente para:",options:["Substituir a conclusão","Dar suporte verificável a uma tese","Evitar o tema","Criar personagens"],answer:1,explanation:"Dados e evidências ajudam a fundamentar os argumentos apresentados."},
 {subject:"Ciências da Natureza",level:1,topic:"Ecologia",q:"Qual ação contribui diretamente para reduzir a quantidade de resíduos enviados a aterros?",options:["Misturar recicláveis","Reciclar materiais separados","Queimar lixo doméstico","Descartar óleo no ralo"],answer:1,explanation:"A separação e reciclagem permitem reaproveitar materiais e reduzir resíduos."},
 {subject:"Ciências da Natureza",level:2,topic:"Energia",q:"Em uma residência, substituir lâmpadas antigas por LED geralmente contribui para:",options:["Aumentar o consumo para mesma iluminação","Reduzir o consumo de energia","Eliminar toda manutenção","Gerar energia no imóvel"],answer:1,explanation:"LEDs são mais eficientes e costumam consumir menos energia para iluminar."},
 {subject:"Ciências da Natureza",level:3,topic:"Biologia",q:"Em um ecossistema, a diminuição intensa de uma população de predadores pode inicialmente favorecer o aumento de qual grupo?",options:["Suas presas","Produtores somente","Decompositores sempre","Todas as espécies igualmente"],answer:0,explanation:"Com menor pressão de predação, a população de presas pode aumentar, dependendo de outros fatores."},
 {subject:"História",level:1,topic:"Brasil",q:"A Lei Áurea, assinada em 1888, teve como principal efeito jurídico:",options:["Criar a República","Abolir legalmente a escravidão","Garantir voto universal","Instituir a CLT"],answer:1,explanation:"A Lei Áurea extinguiu legalmente a escravidão no Brasil."},
 {subject:"História",level:2,topic:"Industrialização",q:"Uma transformação marcante da Revolução Industrial foi:",options:["Expansão da produção mecanizada","Fim imediato das cidades","Desaparecimento do comércio","Retorno geral ao trabalho rural"],answer:0,explanation:"A mecanização e o sistema fabril transformaram a produção e o trabalho."},
 {subject:"História",level:3,topic:"Cidadania",q:"Movimentos sociais e mobilizações populares em diferentes períodos históricos frequentemente buscaram:",options:["Impedir toda mudança","Ampliação de direitos e participação","Eliminar a vida urbana","Substituir leis por costumes apenas"],answer:1,explanation:"Muitos movimentos reivindicaram direitos, participação política e mudanças sociais."},
 {subject:"Geografia",level:1,topic:"Cartografia",q:"Em um mapa, a escala serve para indicar:",options:["A relação entre distância no mapa e no terreno","A temperatura do local","A população total","A altitude de todos os pontos"],answer:0,explanation:"A escala expressa a proporção entre representação e distância real."},
 {subject:"Geografia",level:2,topic:"Urbanização",q:"A expansão urbana sem planejamento pode contribuir para:",options:["Redução automática de desigualdades","Problemas de mobilidade e infraestrutura","Fim da segregação socioespacial","Aumento uniforme de áreas verdes"],answer:1,explanation:"Crescimento sem planejamento pode sobrecarregar transporte, serviços e infraestrutura."},
 {subject:"Geografia",level:3,topic:"Clima",q:"A substituição de vegetação por superfícies impermeáveis nas cidades tende a favorecer:",options:["Maior infiltração em toda área","Escoamento superficial e risco de alagamentos","Redução da temperatura sempre","Aumento uniforme dos aquíferos"],answer:1,explanation:"Superfícies impermeáveis diminuem infiltração e podem intensificar o escoamento superficial."}
, {subject:"Matemática",level:1,topic:"Frações",q:"Uma turma consumiu 3/4 de uma caixa com 20 lápis. Quantos lápis foram usados?",options:["5", "10", "15", "18"],answer:2,explanation:"3/4 de 20 é 20 ÷ 4 × 3 = 15."}, {subject:"Matemática",level:1,topic:"Área",q:"Um terreno retangular mede 8 m por 5 m. Qual é sua área?",options:["13 m²", "26 m²", "40 m²", "80 m²"],answer:2,explanation:"Área do retângulo = base × altura: 8 × 5 = 40 m²."}, {subject:"Matemática",level:1,topic:"Razão",q:"Em uma sala há 12 estudantes e 8 estudantes. Qual é a razão entre 12 e 8 simplificada?",options:["3:2", "2:3", "4:3", "12:8:2"],answer:0,explanation:"Dividindo os dois termos por 4, temos 3:2."}, {subject:"Matemática",level:1,topic:"Unidades",q:"2,5 quilômetros correspondem a quantos metros?",options:["25", "250", "2.500", "25.000"],answer:2,explanation:"Cada quilômetro tem 1.000 metros; 2,5 × 1.000 = 2.500."}, {subject:"Matemática",level:2,topic:"Equações",q:"Resolva: 3x − 7 = 14.",options:["5", "7", "9", "21"],answer:1,explanation:"Somando 7: 3x = 21. Dividindo por 3: x = 7."}, {subject:"Matemática",level:2,topic:"Probabilidade",q:"Uma moeda equilibrada é lançada. Qual a probabilidade de sair cara?",options:["1/4", "1/3", "1/2", "1"],answer:2,explanation:"Há dois resultados equiprováveis e um deles é cara: 1/2."}, {subject:"Matemática",level:2,topic:"Geometria",q:"Um triângulo tem ângulos de 50° e 60°. Qual é o terceiro ângulo?",options:["60°", "70°", "80°", "90°"],answer:1,explanation:"A soma dos ângulos internos é 180°: 180 − 110 = 70°."}, {subject:"Matemática",level:3,topic:"Estatística",q:"Os valores 2, 4, 4, 6 e 9 foram registrados. Qual é a mediana?",options:["2", "4", "5", "6"],answer:1,explanation:"O valor central da lista ordenada é 4."}, {subject:"Matemática",level:3,topic:"Função quadrática",q:"O gráfico de y=x² tem, em x=−3, qual valor de y?",options:["−9", "−6", "6", "9"],answer:3,explanation:"Substituindo: (−3)² = 9."}, {subject:"Matemática",level:3,topic:"Porcentagem",q:"Um produto de R$ 150 recebeu desconto de 20%. Qual o preço final?",options:["R$ 100", "R$ 120", "R$ 125", "R$ 130"],answer:1,explanation:"20% de 150 é 30; 150 − 30 = 120."}, {subject:"Português",level:1,topic:"Gêneros",q:"Um texto que apresenta instruções ordenadas para montar um objeto tem predominância de qual tipo?",options:["Narrativo", "Instrucional", "Poético", "Descritivo"],answer:1,explanation:"Textos instrucionais orientam o leitor a realizar ações."}, {subject:"Português",level:1,topic:"Interpretação",q:"Em um cartaz ‘Leve sua garrafa reutilizável!’, a linguagem busca principalmente:",options:["Persuadir a adotar uma prática", "Narrar um fato passado", "Definir um conceito", "Criar suspense"],answer:0,explanation:"O cartaz incentiva uma ação do leitor."}, {subject:"Português",level:1,topic:"Ortografia",q:"Qual palavra está escrita corretamente?",options:["Excessão", "Concerteza", "Pesquisa", "Previlegio"],answer:2,explanation:"‘Pesquisa’ está grafada corretamente."}, {subject:"Português",level:2,topic:"Figuras de linguagem",q:"‘Seus olhos eram estrelas’ é exemplo de:",options:["Metáfora", "Ironia", "Eufemismo", "Onomatopeia"],answer:0,explanation:"A frase estabelece uma comparação implícita, característica da metáfora."}, {subject:"Português",level:2,topic:"Coesão",q:"Na frase ‘Estudou bastante, portanto foi bem’, ‘portanto’ indica:",options:["Oposição", "Conclusão", "Tempo", "Condição"],answer:1,explanation:"‘Portanto’ é um conectivo conclusivo."}, {subject:"Português",level:2,topic:"Variação linguística",q:"O uso de expressões regionais na fala evidencia:",options:["Erro obrigatório", "Diversidade linguística", "Ausência de gramática", "Uma linguagem universal"],answer:1,explanation:"Variedades regionais são formas legítimas de diversidade linguística."}, {subject:"Português",level:3,topic:"Argumentação",q:"Um autor apresenta uma opinião e dados para defendê-la. A opinião central é chamada de:",options:["Tese", "Legenda", "Rima", "Verbete"],answer:0,explanation:"A tese é a posição central defendida em um texto argumentativo."}, {subject:"Português",level:3,topic:"Intertextualidade",q:"Uma obra recria elementos de outra obra, dialogando com ela. Esse processo é:",options:["Intertextualidade", "Denotação", "Silabação", "Conjugação"],answer:0,explanation:"Intertextualidade é o diálogo entre textos."}, {subject:"Português",level:3,topic:"Semântica",q:"Em ‘A notícia caiu como uma bomba’, a expressão é usada em sentido:",options:["Literal", "Figurado", "Técnico", "Jurídico"],answer:1,explanation:"A expressão figurada indica impacto ou surpresa, não uma bomba real."}, {subject:"Português",level:3,topic:"Redação",q:"Uma proposta de intervenção em uma redação argumentativa deve, idealmente:",options:["Ignorar o problema", "Ser relacionada ao problema e detalhar uma ação", "Repetir o título", "Apresentar apenas uma pergunta"],answer:1,explanation:"Uma intervenção pertinente deve responder ao problema discutido e apresentar elementos concretos."}, {subject:"Ciências da Natureza",level:1,topic:"Ecologia",q:"Qual é o papel dos decompositores nos ecossistemas?",options:["Produzir luz", "Reciclar matéria orgânica", "Impedir a fotossíntese", "Consumir apenas plantas vivas"],answer:1,explanation:"Decompositores transformam matéria orgânica, contribuindo para a reciclagem de nutrientes."}, {subject:"Ciências da Natureza",level:1,topic:"Corpo humano",q:"Qual órgão bombeia o sangue pelo corpo?",options:["Pulmão", "Rim", "Coração", "Estômago"],answer:2,explanation:"O coração impulsiona o sangue pela circulação."}, {subject:"Ciências da Natureza",level:1,topic:"Física",q:"Qual unidade é usada para medir temperatura no Sistema Internacional?",options:["Metro", "Kelvin", "Litro", "Newton"],answer:1,explanation:"A unidade base do SI para temperatura é o kelvin."}, {subject:"Ciências da Natureza",level:2,topic:"Química",q:"A água é formada por quais elementos químicos?",options:["Carbono e oxigênio", "Hidrogênio e oxigênio", "Nitrogênio e hidrogênio", "Sódio e cloro"],answer:1,explanation:"A molécula de água é H₂O: dois átomos de hidrogênio e um de oxigênio."}, {subject:"Ciências da Natureza",level:2,topic:"Energia",q:"Em uma usina hidrelétrica, a energia da água é convertida principalmente em energia elétrica por meio de:",options:["Turbinas e geradores", "Combustão direta", "Painéis solares", "Baterias químicas"],answer:0,explanation:"O movimento da água aciona turbinas conectadas a geradores."}, {subject:"Ciências da Natureza",level:2,topic:"Biologia",q:"A fotossíntese permite que plantas:",options:["Transformem energia luminosa em energia química", "Absorvam apenas oxigênio", "Deixem de necessitar água", "Produzam exclusivamente minerais"],answer:0,explanation:"A fotossíntese utiliza luz para produzir compostos orgânicos."}, {subject:"Ciências da Natureza",level:3,topic:"Genética",q:"Genes são segmentos de moléculas que armazenam informação principalmente em:",options:["DNA", "Lipídios", "Amido", "Água"],answer:0,explanation:"Genes são regiões do DNA que contêm informação biológica."}, {subject:"Ciências da Natureza",level:3,topic:"Física",q:"Se a velocidade de um objeto aumenta e sua massa permanece constante, sua energia cinética:",options:["Diminui", "Aumenta", "Permanece sempre zero", "Não depende da velocidade"],answer:1,explanation:"A energia cinética depende do quadrado da velocidade: Ec=mv²/2."}, {subject:"Ciências da Natureza",level:3,topic:"Ambiente",q:"O aumento de gases de efeito estufa na atmosfera está associado a:",options:["Alterações no balanço térmico do planeta", "Eliminação da gravidade", "Fim do ciclo da água", "Redução permanente da luz solar"],answer:0,explanation:"Gases de efeito estufa retêm parte da energia térmica e influenciam o clima."}, {subject:"Ciências da Natureza",level:3,topic:"Química",q:"Uma solução com pH menor que 7, em condições usuais, é classificada como:",options:["Ácida", "Básica", "Neutra", "Metálica"],answer:0,explanation:"Valores de pH abaixo de 7 indicam caráter ácido."}, {subject:"História",level:1,topic:"Antiguidade",q:"A escrita foi importante para sociedades antigas porque ajudou a:",options:["Registrar informações e administrar atividades", "Eliminar a agricultura", "Impedir o comércio", "Substituir toda tradição oral"],answer:0,explanation:"A escrita apoiou registros, administração, leis e circulação de conhecimento."}, {subject:"História",level:1,topic:"Brasil",q:"A Independência do Brasil é tradicionalmente datada de:",options:["1500", "1789", "1822", "1889"],answer:2,explanation:"A independência foi proclamada em 1822."}, {subject:"História",level:1,topic:"História",q:"Fontes históricas podem incluir:",options:["Somente livros", "Documentos, objetos, imagens e relatos", "Apenas monumentos", "Somente mapas atuais"],answer:1,explanation:"Historiadores analisam diferentes tipos de evidência histórica."}, {subject:"História",level:2,topic:"Revoluções",q:"A Revolução Francesa de 1789 ficou associada, entre outros fatores, à contestação:",options:["Dos privilégios e da ordem absolutista", "Da industrialização digital", "Da navegação espacial", "Da agricultura neolítica"],answer:0,explanation:"A revolução contestou estruturas políticas e sociais do Antigo Regime."}, {subject:"História",level:2,topic:"Brasil",q:"Durante o período colonial, a economia açucareira no Brasil esteve fortemente ligada:",options:["À produção em grandes propriedades e trabalho escravizado", "À indústria automobilística", "À mineração de petróleo", "À agricultura exclusivamente familiar"],answer:0,explanation:"A produção açucareira colonial envolveu latifúndios e escravização de pessoas."}, {subject:"História",level:2,topic:"Guerra Fria",q:"A Guerra Fria foi marcada principalmente pela rivalidade entre:",options:["EUA e União Soviética", "Portugal e Espanha", "Egito e Roma", "China e Japão antigos"],answer:0,explanation:"A disputa geopolítica envolveu Estados Unidos e União Soviética e seus aliados."}, {subject:"História",level:3,topic:"Cidadania",q:"A conquista de direitos ao longo da história costuma resultar de:",options:["Processos sociais, mobilizações e disputas políticas", "Uma única decisão sem participação", "A ausência de conflitos", "Mudanças exclusivamente tecnológicas"],answer:0,explanation:"Direitos foram construídos por diferentes processos e mobilizações sociais."}, {subject:"História",level:3,topic:"Industrialização",q:"A urbanização ligada à industrialização alterou principalmente:",options:["Organização do trabalho e crescimento das cidades", "A rotação da Terra", "A formação de oceanos", "A extinção de toda agricultura"],answer:0,explanation:"Industrialização e urbanização transformaram trabalho, cidades e relações sociais."}, {subject:"História",level:3,topic:"História contemporânea",q:"A criação de organismos internacionais após grandes conflitos buscou, entre outros objetivos:",options:["Promover cooperação e diálogo entre países", "Eliminar todos os governos", "Substituir culturas locais", "Proibir a ciência"],answer:0,explanation:"Instituições internacionais foram criadas para apoiar cooperação e paz, entre outras funções."}, {subject:"Geografia",level:1,topic:"Cartografia",q:"As linhas imaginárias que medem posições norte-sul a partir do Equador são:",options:["Meridianos", "Paralelos", "Curvas de nível", "Fronteiras"],answer:1,explanation:"Paralelos são linhas de latitude, medidas a partir do Equador."}, {subject:"Geografia",level:1,topic:"Geografia",q:"Qual é o maior oceano da Terra?",options:["Atlântico", "Índico", "Pacífico", "Ártico"],answer:2,explanation:"O oceano Pacífico é o maior em área."}, {subject:"Geografia",level:1,topic:"Recursos naturais",q:"A água doce disponível para uso humano está distribuída:",options:["De forma uniforme", "De forma desigual", "Somente nos oceanos", "Exclusivamente em rios"],answer:1,explanation:"A disponibilidade de água doce varia espacialmente e depende de fatores naturais e humanos."}, {subject:"Geografia",level:2,topic:"Clima",q:"A latitude influencia o clima principalmente porque altera:",options:["O ângulo e a intensidade da incidência solar", "A composição dos continentes", "A gravidade local", "A duração de todos os meses"],answer:0,explanation:"A incidência solar varia com a latitude e influencia temperaturas médias."}, {subject:"Geografia",level:2,topic:"População",q:"O envelhecimento populacional ocorre quando aumenta a proporção de:",options:["Pessoas idosas", "Crianças apenas", "Imigrantes sempre", "Pessoas em áreas rurais"],answer:0,explanation:"O envelhecimento demográfico reflete aumento relativo da população idosa."}, {subject:"Geografia",level:2,topic:"Agricultura",q:"A rotação de culturas pode contribuir para:",options:["Melhorar manejo do solo e reduzir certos problemas agrícolas", "Aumentar sempre a erosão", "Eliminar a biodiversidade", "Impedir a produção"],answer:0,explanation:"Alternar culturas pode ajudar na fertilidade e no controle de pragas."}, {subject:"Geografia",level:3,topic:"Globalização",q:"As cadeias globais de produção são caracterizadas por:",options:["Etapas produtivas distribuídas entre diferentes lugares", "Produção sempre em um único país", "Ausência de transporte", "Fim das trocas comerciais"],answer:0,explanation:"Produção e serviços podem estar organizados em diferentes países e regiões."}, {subject:"Geografia",level:3,topic:"Geopolítica",q:"Uma consequência possível da dependência de um país de poucos fornecedores de um recurso é:",options:["Maior vulnerabilidade a interrupções de abastecimento", "Autonomia garantida", "Fim dos preços", "Impossibilidade de comércio"],answer:0,explanation:"Concentrar fornecedores pode aumentar riscos diante de crises e interrupções."}, {subject:"Geografia",level:3,topic:"Urbanização",q:"A segregação socioespacial nas cidades se refere:",options:["À distribuição desigual de grupos sociais e acesso a espaços e serviços", "À distribuição igualitária de renda", "À ausência de bairros", "A um fenômeno exclusivamente rural"],answer:0,explanation:"Segregação socioespacial envolve desigualdades na localização e no acesso urbano."}
];
let quizCurrent = null;
function renderQuizStats(){
 const q=data.quiz||(data.quiz={xp:0,correct:0,subjectStats:{},answered:{}});
 $("quizXP").textContent=q.xp||0; $("quizLevel").textContent=Math.floor((q.xp||0)/100)+1; $("quizCorrect").textContent=q.correct||0;
 const stats=$("quizStatsBySubject"); if(!stats)return; stats.innerHTML="";
 Object.entries(q.subjectStats||{}).forEach(([subject,st])=>{const div=document.createElement("div");div.innerHTML=`<strong>${escapeHTML(subject)}</strong><small>${st.correct||0} acertos • ${st.xp||0} XP</small>`;stats.appendChild(div);});
}
$("quizStart").addEventListener("click",()=>{
 try {
  const subject=$("quizSubject").value, level=Number($("quizDifficulty").value);
  const pool=quizBank.filter(x=>x.subject===subject&&x.level===level);
  if(!pool.length){$("quizArea").innerHTML='<p class="empty">Ainda não há questões neste nível. Experimente outro nível.</p>';return;}
  quizCurrent=pool[Math.floor(Math.random()*pool.length)]; renderQuizQuestion(quizCurrent); $("quizFeedback").textContent="";
 } catch(err) { console.error("Erro ao iniciar desafio:",err); $("quizFeedback").textContent="Não foi possível iniciar. Atualize a página e tente novamente."; }
});
function renderQuizQuestion(q){const area=$("quizArea");area.innerHTML=`<article class="quiz-question"><small>${escapeHTML(q.topic)} • Nível ${q.level}</small><h3>${escapeHTML(q.q)}</h3><div class="quiz-options">${q.options.map((o,i)=>`<button class="quiz-option" data-choice="${i}" type="button">${String.fromCharCode(65+i)}. ${escapeHTML(o)}</button>`).join("")}</div></article>`;area.querySelectorAll(".quiz-option").forEach(btn=>btn.addEventListener("click",()=>answerQuiz(Number(btn.dataset.choice),q)));}
function answerQuiz(choice,q){const area=$("quizArea");area.querySelectorAll(".quiz-option").forEach(b=>b.disabled=true);const right=choice===q.answer;const award=right?[10,20,30][q.level-1]:0;data.quiz=data.quiz||{xp:0,correct:0,subjectStats:{},answered:{}};data.quiz.subjectStats=data.quiz.subjectStats||{};const st=data.quiz.subjectStats[q.subject]||(data.quiz.subjectStats[q.subject]={correct:0,xp:0,attempts:0});st.attempts=(st.attempts||0)+1;if(right){data.quiz.xp=(data.quiz.xp||0)+award;data.quiz.correct=(data.quiz.correct||0)+1;st.correct++;st.xp+=award;}const feedback=$("quizFeedback");feedback.innerHTML=`${right?'✅ Correto! +'+award+' XP':'❌ Não foi dessa vez.'} <br><small>${escapeHTML(q.explanation)}</small>`;saveData();renderQuizStats();}
