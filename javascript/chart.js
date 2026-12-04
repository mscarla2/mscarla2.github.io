// javascript/chart.js
// Ensure this code runs after the DOM is loaded or the script is defer/at end of body
document.addEventListener("DOMContentLoaded", function() {
  const ctx = document.getElementById('skillsChart');
  if (ctx) {
      new Chart(ctx.getContext('2d'), {
          type: 'radar',
          data: {
              labels: ['OS', 'C++', 'TinyML', ['Low-Latency', 'Execution'], ['Deep', 'Learning'], ['Reinforcement', 'Learning'], ['Signal', 'Processing'], ['Statistical', 'Modeling'], ['Numerical', 'Optimization']],
              datasets: [{
                  label: 'Proficiency',
                  data: [5, 6, 6, 8, 6, 5, 7, 6, 6],
                  backgroundColor: 'rgba(232, 163, 61, 0.2)', // amber theme
                  borderColor: 'rgba(232, 163, 61, 1)',
                  borderWidth: 2,
                  pointBackgroundColor: 'rgba(232, 163, 61, 1)',
              }]
          },
          options: {
              responsive: true,
              maintainAspectRatio: false,
              layout: {
                  padding: { top: 0, bottom: 0, left: 2, right: 2 }
              },
              scales: {
                  r: {
                      beginAtZero: true,
                      max: 10,
                      ticks: { display: false, stepSize: 2 }, // Hide numbers for cleaner look
                      grid: { color: 'rgba(234, 231, 221, 0.12)' },
                      angleLines: { color: 'rgba(234, 231, 221, 0.12)' },
                      pointLabels: {
                          color: '#eae7dd',
                          padding: 4,
                          font: { family: 'IBM Plex Mono', size: 10 }
                      }
                  }
              },
              plugins: {
                  legend: { display: false } // Hide legend for cleaner look
              }
          }
      });
  }
});