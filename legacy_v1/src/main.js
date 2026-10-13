(function () {
  const canvas = document.getElementById("gameCanvas");
  const ui = {
    gameShell: document.querySelector(".game-shell"),
    terrainName: document.getElementById("terrainName"),
    stageTitle: document.getElementById("stageTitle"),
    phaseText: document.getElementById("phaseText"),
    levelText: document.getElementById("levelText"),
    coinText: document.getElementById("coinText"),
    xpText: document.getElementById("xpText"),
    armyText: document.getElementById("armyText"),
    enemyText: document.getElementById("enemyText"),
    chapterCard: document.getElementById("chapterCard"),
    levelCard: document.getElementById("levelCard"),
    bossBadge: document.getElementById("bossBadge"),
    terrainCard: document.getElementById("terrainCard"),
    terrainEffect: document.getElementById("terrainEffect"),
    enemyCardList: document.getElementById("enemyCardList"),
    hintCard: document.getElementById("hintCard"),
    formationName: document.getElementById("formationName"),
    formationToast: document.getElementById("formationToast"),
    rosterCards: document.getElementById("rosterCards"),
    heroModal: document.getElementById("heroModal"),
    heroChoices: document.getElementById("heroChoices"),
    prepDock: document.getElementById("prepDock"),
    prepTitle: document.getElementById("prepTitle"),
    prepPreview: document.getElementById("prepPreview"),
    recruitList: document.getElementById("recruitList"),
    soldierUpgradeList: document.getElementById("soldierUpgradeList"),
    heroUpgradeList: document.getElementById("heroUpgradeList"),
    resultModal: document.getElementById("resultModal"),
    resultTitle: document.getElementById("resultTitle"),
    resultText: document.getElementById("resultText")
  };

  const game = new window.TidefrontGame(canvas, ui);

  document.getElementById("startBattleBtn").addEventListener("click", () => {
    game.startBattle();
  });

  document.getElementById("resultBtn").addEventListener("click", () => {
    game.continueAfterResult();
  });

  document.getElementById("pauseBtn").addEventListener("click", event => {
    game.paused = !game.paused;
    event.currentTarget.textContent = game.paused ? "繼續" : "暫停";
  });

  document.getElementById("speedBtn").addEventListener("click", event => {
    game.speed = game.speed === 1 ? 2 : 1;
    event.currentTarget.textContent = `${game.speed}x`;
  });

  document.getElementById("restartBtn").addEventListener("click", () => {
    game.reset();
  });

  document.querySelectorAll(".shop-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      const name = tab.dataset.tab;
      document.querySelectorAll(".shop-tab").forEach(item => item.classList.toggle("active", item === tab));
      document.querySelectorAll(".shop-page").forEach(page => page.classList.toggle("active", page.dataset.page === name));
    });
  });

  document.querySelectorAll(".formation-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      game.setFormation(tab.dataset.formation);
      document.querySelectorAll(".formation-tab").forEach(item => item.classList.toggle("active", item.dataset.formation === tab.dataset.formation));
    });
  });

  requestAnimationFrame(ts => game.loop(ts));
})();
