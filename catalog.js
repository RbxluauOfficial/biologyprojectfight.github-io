"use strict";

const teams = {
  plant: ["meristem", "epidermis", "ground", "vascular", "support"],
  animal: ["epithelium", "connective", "muscle", "nervous"]
};

const tissues = {
  meristem: {
    name: "წარმომშობი ქსოვილი",
    description: "მისი პატარა, დიდბირთვიანი უჯრედები სწრაფად იყოფა და მცენარის ზრდას უზრუნველყოფს."
  },
  epidermis: {
    name: "მფარავი ქსოვილი",
    description: "მჭიდროდ განლაგებული უჯრედები რომლებიც მცენარის ორგანოებს გამოშრობისგან, დაზიანებისა და მიკრობების შეღწევისგან იცავს."
  },
  ground: {
    name: "ძირითადი ქსოვილი",
    description: "ფოთლის ძირითად ქსოვილში ფოტოსინთეზი მიმდინარეობს. ფესვებსა და ღეროებში ეს ქსოვილი წყალსა და საკვებ ნივთიერებებს იმარაგებს."
  },
  vascular: {
    name: "გამტარი ქსოვილი",
    description: "ქსილემას წყალი და მინერალური ნივთიერებები ფესვებიდან გადააქვს, ხოლო ფლოემას შაქრები კი მცენარის სხვა ორგანოებამდე გადააქვს."
  },
  support: {
    name: "მექანიკური ქსოვილი",
    description: "სქელკედლიანი უჯრედები რომელიც მცენარეს სიმტკიცეს ანიჭებს და ფორმის შენარჩუნებაში ეხმარება."
  },
  epithelium: {
    name: "ეპითელური ქსოვილი",
    description: "ფარავს სხეულსა და ორგანოებს. მის ქვეშ მდებარე ქსოვილებს დაზიანებისგან, გამოშრობისა და მიკრობების შეღწევისგან იცავს.",
    levels: ["ბრტყელი, კუბური, ცილინდრული", "მრავალშრიანი", "ჯირკვლოვანი"]
  },
  connective: {
    name: "შემაერთებელი ქსოვილი",
    description: "ამაგრებს და იცავს ორგანოებს, მონაწილეობს ნივთიერებების გადატანაში. შეიცავს ბევრ უჯრედშორის ნივთიერებას.",
    levels: ["ხრტილი, ცხიმოვანი შემაერთებელი ქსოვილი", "ძვალი, მყესი", "სისხლი"]
  },
  muscle: {
    name: "კუნთოვანი ქსოვილი",
    description: "მისი შეკუმშვა უზრუნველყოფს სხეულის მოძრაობას, გულისცემასა და საჭმლის მომნელებელ გზებში საკვების გადაადგილებას.",
    levels: ["გლუვი", "გულის განივზოლიანი", "ჩონჩხის განივზოლიანი"]
  },
  nervous: {
    name: "ნერვული ქსოვილი",
    description: "ნერვული იმპულსების გადაცემით ორგანოების მუშაობას არეგულირებს. გლიური უჯრედები ნეირონებს კვებავს და იცავს.",
    levels: ["გლიური უჯრედები", "ნეირონები"]
  }
};

const abilities = {
  divide: "უჯრედების გაყოფით ყოველ მეორე შეტევაზე 6 სიცოცხლეს იბრუნებს.",
  cuticle: "კუტიკულა პირველი სამი დარტყმის ზიანს 6-6 ქულით ამცირებს.",
  store: "დაგროვილი ენერგიით ყოველ მესამე შეტევაზე 9-ით მეტ ზიანს აყენებს.",
  transport: "ყოველ მეორე შეტევაზე გუნდის ყველაზე დასუსტებულ წევრს 8 სიცოცხლეს აღუდგენს.",
  reinforce: "სანამ ველზეა, თანაგუნდელების დაცვას 6 პროცენტული პუნქტით ზრდის. ეფექტი არ ჯამდება.",
  barrier: "დამცავი შრე პირველი სამი დარტყმის ზიანს 5-5 ქულით ამცირებს.",
  delay: "ყოველ მესამე შეტევაზე მეტოქის მომდევნო დარტყმას 0,5 წამით აყოვნებს.",
  contract: "ძლიერი შეკუმშვით ყოველ მესამე შეტევაზე 9-ით მეტ ზიანს აყენებს."
};

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function sprite(id) {
  return `<i class="sprite ${id}"><img src="assets/tissues.png" alt=""></i>`;
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const selectedLevels = {};

function initCatalog({ spawn, updateLevel, isFull, sound }) {
  const dialog = document.querySelector("#catalog");
  const slide = document.querySelector("#slide");
  const thumbnails = document.querySelector("#thumbnails");
  const add = document.querySelector("#spawn");
  const position = { plant: 0, animal: 0 };
  let team;
  let current;
  let touchStart;

  function renderStats() {
    const level = selectedLevels[current] || 1;
    const { hp, attack, armor, ability } = Battle.stats(current, level);
    const { levels } = tissues[current];
    if (levels) {
      for (const button of slide.querySelectorAll("[data-level]")) {
        button.setAttribute("aria-pressed", Number(button.dataset.level) === level);
      }
      slide.querySelector(".type").textContent = levels[level - 1];
    }
    slide.querySelector(".stats").innerHTML = `
      <span>${icon("heart")}სიცოცხლე <b>${hp}</b></span>
      <span>${icon("sword")}შეტევა <b>${attack}</b></span>
      <span>${icon("shield")}დაცვა <b>${armor}%</b></span>`;
    slide.querySelector(".ability").textContent = abilities[ability];
  }

  function show(index, direction = 0) {
    const ids = teams[team];
    position[team] = (index + ids.length) % ids.length;
    current = ids[position[team]];
    const { name, description, levels } = tissues[current];
    const previous = slide.firstElementChild;
    const item = document.createElement("article");
    item.innerHTML = `
      <div class="specimen">${sprite(current)}</div>
      <h3>${name}</h3>
      <p class="description">${description}</p>
      ${levels ? `
        <div class="levels" role="group" aria-label="დონე">
          ${levels.map((_, i) => `<button data-level="${i + 1}">დონე ${i + 1}</button>`).join("")}
        </div>
        <p class="type"></p>` : ""}
      <div class="stats"></div>
      <div class="power">${icon("zap")}<p class="ability"></p></div>`;
    slide.replaceChildren(item);
    renderStats();
    for (const [i, tab] of [...thumbnails.children].entries()) {
      tab.setAttribute("aria-pressed", i === position[team]);
    }

    if (direction && previous && !reducedMotion.matches) {
      const options = { duration: 280, easing: "cubic-bezier(.22,.7,.25,1)" };
      previous.inert = true;
      previous.classList.add("leaving");
      slide.append(previous);
      previous.animate([
        { transform: "translateX(0)", opacity: 1 },
        { transform: `translateX(${-100 * direction}%)`, opacity: 0 }
      ], options).onfinish = () => previous.remove();
      item.animate([
        { transform: `translateX(${100 * direction}%)`, opacity: 0 },
        { transform: "translateX(0)", opacity: 1 }
      ], options);
    }
  }

  function move(direction) {
    sound("tick");
    show(position[team] + direction, direction);
  }

  for (const card of document.querySelectorAll(".category")) {
    card.onclick = () => {
      team = card.dataset.team;
      dialog.querySelector("h2").textContent = card.innerText;
      thumbnails.replaceChildren();
      teams[team].forEach((id, i) => {
        const button = document.createElement("button");
        button.className = "thumbnail";
        button.innerHTML = sprite(id);
        button.setAttribute("aria-label", tissues[id].name);
        button.onclick = () => {
          sound("tick");
          show(i, Math.sign(i - position[team]));
        };
        thumbnails.append(button);
      });
      add.disabled = isFull(team);
      add.innerHTML = add.disabled ? "გუნდი სავსეა (5/5)" : icon("plus") + "დამატება";
      show(position[team]);
      dialog.showModal();
      dialog.scrollTop = 0;
      sound("tick");
    };
  }

  slide.addEventListener("click", event => {
    const button = event.target.closest("[data-level]");
    if (!button) return;
    selectedLevels[current] = Number(button.dataset.level);
    updateLevel(current);
    renderStats();
    sound("tick");
  });
  dialog.querySelector(".previous").onclick = () => move(-1);
  dialog.querySelector(".next").onclick = () => move(1);
  dialog.addEventListener("keydown", event => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  function swipeDistance(touch) {
    if (!touchStart) return 0;
    const dx = touch.clientX - touchStart.clientX;
    const dy = touch.clientY - touchStart.clientY;
    return Math.abs(dx) > Math.abs(dy) * 1.5 ? dx : 0;
  }
  slide.addEventListener("touchstart", event => {
    touchStart = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  slide.addEventListener("touchmove", event => {
    // A native fling can swallow the first tap on the add button after a swipe.
    if (event.cancelable && swipeDistance(event.touches[0])) event.preventDefault();
  }, { passive: false });
  slide.addEventListener("touchend", event => {
    const distance = swipeDistance(event.changedTouches[0]);
    if (Math.abs(distance) > 45) move(distance < 0 ? 1 : -1);
    touchStart = null;
  });
  add.onclick = () => {
    dialog.close();
    spawn(team, current);
  };
}
