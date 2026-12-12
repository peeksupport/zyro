/* Zyro Store — theme, cookies, mobile nav, basic hardening */
(function () {
  "use strict";

  var root = document.documentElement;
  var toggle = document.getElementById("theme-toggle");
  var iconSun = document.getElementById("icon-sun");
  var iconMoon = document.getElementById("icon-moon");

  var savedTheme = null;
  try {
    savedTheme = localStorage.getItem("zyro-theme");
  } catch (e) {}

  var prefersDark = false;
  try {
    prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch (e) {}

  var initialTheme = savedTheme || (prefersDark ? "dark" : "light");

  function applyTheme(theme) {
    if (theme !== "dark" && theme !== "light") theme = "light";
    root.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("zyro-theme", theme);
    } catch (e) {}
    if (iconSun && iconMoon) {
      iconSun.style.display = theme === "dark" ? "block" : "none";
      iconMoon.style.display = theme === "dark" ? "none" : "block";
    }
  }

  applyTheme(initialTheme);

  if (toggle) {
    toggle.addEventListener("click", function () {
      var current = root.getAttribute("data-theme");
      applyTheme(current === "dark" ? "light" : "dark");
    });
  }

  /* Cookies */
  var banner = document.getElementById("cookie-banner");
  var acceptBtn = document.getElementById("cookie-accept");
  var rejectBtn = document.getElementById("cookie-reject");
  var COOKIE_KEY = "zyro-cookie-consent";

  function hideBanner() {
    if (!banner) return;
    banner.classList.remove("visible");
    setTimeout(function () {
      banner.style.display = "none";
    }, 320);
  }

  function showBanner() {
    if (!banner) return;
    banner.style.display = "block";
    requestAnimationFrame(function () {
      banner.classList.add("visible");
    });
  }

  if (banner) {
    var consent = null;
    try {
      consent = localStorage.getItem(COOKIE_KEY);
    } catch (e) {}
    if (!consent) setTimeout(showBanner, 500);
    if (acceptBtn) {
      acceptBtn.addEventListener("click", function () {
        try {
          localStorage.setItem(COOKIE_KEY, "accepted");
        } catch (e) {}
        hideBanner();
      });
    }
    if (rejectBtn) {
      rejectBtn.addEventListener("click", function () {
        try {
          localStorage.setItem(COOKIE_KEY, "necessary");
        } catch (e) {}
        hideBanner();
      });
    }
  }

  /* Mobile menu */
  var menuBtn = document.getElementById("menu-toggle");
  var mobileNav = document.getElementById("mobile-nav");
  var menuClose = document.getElementById("menu-close");

  function openMenu() {
    if (!mobileNav) return;
    mobileNav.classList.add("open");
    mobileNav.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeMenu() {
    if (!mobileNav) return;
    mobileNav.classList.remove("open");
    mobileNav.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  if (menuBtn) menuBtn.addEventListener("click", openMenu);
  if (menuClose) menuClose.addEventListener("click", closeMenu);
  if (mobileNav) {
    mobileNav.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", closeMenu);
    });
  }

  /* Basic client hardening: external links */
  document.querySelectorAll('a[href^="http"]').forEach(function (a) {
    if (!a.hostname || a.hostname === window.location.hostname) return;
    a.setAttribute("rel", "noopener noreferrer");
    if (!a.target) a.target = "_blank";
  });
})();
