const cyclists = window.DATA.cyclists;
const select = document.getElementById('cyclist');
const pages = document.querySelectorAll('main section');
const links = document.querySelectorAll('nav a');

// choix du cycliste
cyclists.forEach(c => select.add(new Option(c.label, c.id)));

let saved = null;
try { saved = localStorage.getItem('cyclist'); } catch (e) {}
select.value = cyclists.some(c => c.id === saved) ? saved : cyclists[0].id;

select.addEventListener('change', () => {
  try { localStorage.setItem('cyclist', select.value); } catch (e) {}
  render();
});

function current() {
  return cyclists.find(c => c.id === select.value);
}

// une fonction de dessin par page ; on ne dessine que la page affichée
// (un graphe dessiné dans une page cachée n'a pas de largeur)
const dessins = { profil: drawProfil, externe: drawExterne, interne: drawInterne, evolution: drawEvolution,
                  risque: drawRisque };
let pageCourante = pages[0].id;

function render() {
  const c = current();
  document.querySelector('.who').textContent =
    `${c.weight_kg} kg, ${c.years.join(' et ')}, ${c.n_rides} sorties vélo, ${c.n_other} autres séances`;
  document.querySelector('.print-name').textContent = `${c.label} (${c.weight_kg} kg)`;
  document.querySelector('.print-date').textContent = 'Édité le ' + new Date().toLocaleDateString('fr-FR');

  dessins[pageCourante](c);
}

// navigation : une page par section
function show() {
  let id = location.hash.slice(1);
  if (!document.getElementById(id)) id = pages[0].id;

  pages.forEach(p => p.hidden = p.id !== id);
  links.forEach(a => a.classList.toggle('active', a.hash === '#' + id));

  pageCourante = id;
  render();
}

// export PDF : on affiche toutes les pages, on les dessine toutes, puis l'impression du navigateur
// ("Enregistrer au format PDF" dans la fenêtre d'impression)
function preparerImpression() {
  document.body.classList.add('printing');
  Object.values(dessins).forEach(dessin => dessin(current()));
}

function finirImpression() {
  document.body.classList.remove('printing');
  render();
}

document.getElementById('pdf').addEventListener('click', () => {
  preparerImpression();
  setTimeout(() => window.print(), 200);
});
window.addEventListener('beforeprint', preparerImpression);
window.addEventListener('afterprint', finirImpression);

window.addEventListener('hashchange', show);
show();
