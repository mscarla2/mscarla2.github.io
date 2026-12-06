document.addEventListener("DOMContentLoaded", function () {
  // Fetch nav.html from the root directory.
  fetch("/nav.html")
    .then((response) => {
      if (!response.ok) throw new Error("Navbar not found");
      return response.text();
    })
    .then((html) => {
      document.getElementById("navbar").innerHTML = html;

      // Make the navbar burger functional on mobile
      const burger = document.querySelector(".navbar-burger");
      const menu = document.querySelector(".navbar-menu");
      burger.addEventListener("click", () => {
        burger.classList.toggle("is-active");
        menu.classList.toggle("is-active");
      });

      // Highlight the nav link for the section being viewed.
      const here = window.location.pathname;
      document.querySelectorAll(".navbar-menu a.navbar-item").forEach((link) => {
        if (here.startsWith(new URL(link.href).pathname)) link.classList.add("is-active");
      });
    })
    .catch((error) => console.error("Error loading the navbar:", error));
});