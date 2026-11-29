// page Fatigue et risque : un feu par jour à partir de la charge (TSB, monotonie)
// et des marqueurs de réponse (Hooper, coût perçu, efficacité) comparés aux 28 jours précédents du coureur

function zGlissant(valeurs, fenetre = 28, minPoints = 5) {
  // z-score de chaque valeur par rapport aux valeurs des 28 jours précédents (le jour lui-même exclu)
  return valeurs.map((x, i) => {
    if (x == null) return null;
    const ref = valeurs.slice(Math.max(0, i - fenetre), i).filter(v => v != null);
    if (ref.length < minPoints) return null;
    const m = ref.reduce((a, b) => a + b, 0) / ref.length;
    const sd = Math.sqrt(ref.reduce((a, b) => a + (b - m) ** 2, 0) / (ref.length - 1));
    if (!(sd > 0)) return null;
    return Math.max(-5, Math.min(5, (x - m) / sd));   // plafonné à ±5 : au-delà, c'est une valeur aberrante
  });
}

function monotonie(charge) {
  // Foster : moyenne / écart-type de la charge des 7 derniers jours (jours de repos à 0)
  return charge.map((_, i) => {
    if (i < 6) return null;
    const sem = charge.slice(i - 6, i + 1);
    const m = sem.reduce((a, b) => a + b, 0) / 7;
    const sd = Math.sqrt(sem.reduce((a, b) => a + (b - m) ** 2, 0) / 6);
    return sd > 0 ? m / sd : null;
  });
}

// les marqueurs ne sont pas mesurés tous les jours : on prend la dernière valeur des 3 derniers jours
function recent(serie, i, jours = 3) {
  for (let k = i; k > i - jours && k >= 0; k--) if (serie[k] != null) return serie[k];
  return null;
}

function analyseRisque(d, seuils) {
  const charge = d.date.map((_, i) => d.tss_velo[i] + d.tss_velo_fc[i] + d.tss_autre[i]);
  const mono = monotonie(charge);
  // signes choisis pour que "plus haut = moins bien" pour les trois marqueurs
  const marqueurs = {
    'Hooper': zGlissant(d.hooper),
    'coût perçu': zGlissant(d.cout_percu),
    'efficacité': zGlissant(d.efficacite).map(z => z == null ? null : -z)
  };

  const jours = d.date.map((date, i) => {
    const chargeHaute = d.tsb[i] < seuils.tsb || (mono[i] != null && mono[i] > seuils.monotonie);
    const degrades = Object.keys(marqueurs).filter(n => {
      const z = recent(marqueurs[n], i);
      return z != null && z > seuils.z;
    });
    return { date, chargeHaute, degrades, couleur: chargeHaute && degrades.length >= seuils.nb ? 'orange' : 'vert' };
  });

  // épisodes : suites de jours orange (2 jours de trou au plus)
  const episodes = [];
  jours.forEach((j, i) => {
    if (j.couleur !== 'orange') return;
    const dernier = episodes.at(-1);
    if (dernier && i - dernier.fin <= 3) dernier.fin = i;
    else episodes.push({ debut: i, fin: i });
  });

  // rebond : 7 à 14 jours après la fin de l'épisode, les marqueurs sont-ils revenus à la normale ?
  for (const e of episodes) {
    e.tsbMin = Math.min(...d.tsb.slice(e.debut, e.fin + 1));
    e.marqueurs = [...new Set(jours.slice(e.debut, e.fin + 1).flatMap(j => j.degrades))];
    const a = e.fin + 7, b = Math.min(e.fin + 14, jours.length - 1);
    if (a > jours.length - 1) { e.issue = 'en cours'; continue; }
    const apres = jours.slice(a, b + 1);
    const encore = apres.filter(j => j.degrades.length >= seuils.nb).length;
    e.issue = encore > apres.length / 2 ? 'non récupéré' : 'récupéré';
    if (e.issue === 'non récupéré') apres.forEach(j => { if (j.degrades.length >= seuils.nb) j.couleur = 'rouge'; });
  }
  return { charge, mono, marqueurs, jours, episodes };
}

const FEU = { vert: '#1baf7a', orange: '#fab219', rouge: '#d03b3b' };

function lireSeuils() {
  const seuils = {
    tsb: +document.getElementById('seuil-tsb').value,
    monotonie: +document.getElementById('seuil-mono').value,
    z: +document.getElementById('seuil-z').value,
    nb: +document.getElementById('seuil-nb').value
  };
  document.querySelectorAll('.reglages input').forEach(inp => inp.nextElementSibling.textContent = inp.value);
  return seuils;
}

function drawRisque(c) {
  const d = c.evolution;
  const seuils = lireSeuils();
  const r = analyseRisque(d, seuils);
  const compte = coul => r.jours.filter(j => j.couleur === coul).length;
  const ligneSeuil = (valeur, label) => ({
    type: 'line', label, data: d.date.map(() => valeur), borderColor: '#999', borderDash: [6, 4], borderWidth: 1
  });

  document.getElementById('risque-info').textContent =
    `${compte('vert')} jours verts, ${compte('orange')} orange, ${compte('rouge')} rouges ; ` +
    `${r.episodes.length} épisodes de fatigue.`;

  // fraîcheur et feu du jour (bande de couleur en bas du graphe)
  chart('risque-feu', {
    data: {
      labels: d.date,
      datasets: [
        { type: 'line', label: 'Fraîcheur (TSB)', data: d.tsb, borderColor: COULEURS.vert, yAxisID: 'y' },
        ligneSeuil(seuils.tsb, 'Seuil TSB'),
        { type: 'bar', label: 'Feu du jour', data: d.date.map(() => 1), yAxisID: 'feu',
          backgroundColor: r.jours.map(j => FEU[j.couleur]), barPercentage: 1, categoryPercentage: 1 }
      ]
    },
    options: {
      interaction: { mode: 'index', intersect: false },
      plugins: { tooltip: { callbacks: { afterBody: items => {
        const j = r.jours[items[0].dataIndex];
        return j.degrades.length ? 'Marqueurs : ' + j.degrades.join(', ') : '';
      } } } },
      scales: {
        x: { ticks: { maxTicksLimit: 12 } },
        y: { title: { display: true, text: 'TSB' } },
        feu: { display: false, min: 0, max: 12 }
      }
    }
  });

  const couleursMarqueurs = [COULEURS.violet, COULEURS.orange, COULEURS.bleu];
  chart('risque-marqueurs', {
    type: 'line',
    data: {
      labels: d.date,
      datasets: [
        ...Object.entries(r.marqueurs).map(([nom, z], k) => ({
          label: nom, data: z, borderColor: couleursMarqueurs[k], borderWidth: 1.5, spanGaps: true
        })),
        ligneSeuil(seuils.z, 'Seuil')
      ]
    },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: { x: { ticks: { maxTicksLimit: 12 } }, y: { title: { display: true, text: 'z-score' } } }
    }
  });

  chart('risque-monotonie', {
    data: {
      labels: d.date,
      datasets: [
        { type: 'line', label: 'Monotonie (7 jours)', data: r.mono, borderColor: COULEURS.violet, yAxisID: 'y' },
        ligneSeuil(seuils.monotonie, 'Seuil'),
        { type: 'bar', label: 'Charge du jour (TSS)', data: r.charge, backgroundColor: COULEURS.gris, yAxisID: 'y1' }
      ]
    },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { ticks: { maxTicksLimit: 12 } },
        y: { title: { display: true, text: 'monotonie' } },
        y1: { position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: 'TSS' } }
      }
    }
  });

  const lignes = r.episodes.map(e => `
    <tr>
      <td>${d.date[e.debut]}</td><td>${e.fin - e.debut + 1} j</td><td>${arrondi(e.tsbMin)}</td>
      <td>${e.marqueurs.join(', ')}</td><td class="issue-${e.issue.replace(' ', '-')}">${e.issue}</td>
    </tr>`).join('');
  document.getElementById('risque-episodes').innerHTML =
    '<tr><th>Début</th><th>Durée</th><th>TSB min</th><th>Marqueurs dégradés</th><th>7 à 14 j après</th></tr>' +
    (lignes || '<tr><td colspan="5">Aucun épisode avec ces seuils.</td></tr>');
}

document.querySelectorAll('.reglages input').forEach(inp => inp.addEventListener('input', () => drawRisque(current())));
