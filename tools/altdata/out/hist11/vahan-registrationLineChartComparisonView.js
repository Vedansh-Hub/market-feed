let registrationLineChartsComparison = null;
async function fetchRegistrationLineChartView(stateCode, rtoCode, toYear, fromYear, vehicleClasses, vehicleSubCategories, timePeriod, vehicleCategoryGroup, vehicleType) {
    $('#registrationLineChartLoaderView').show(); 
    $('#registrationLineChartView').hide();

    const queryString = new URLSearchParams({
        fromYear: fromYear,
        toYear: toYear,
        stateCode: stateCode,
        rtoCode: rtoCode,
        vehicleClasses: vehicleClasses,
        vehicleSubCategories: vehicleSubCategories,
        timePeriod: timePeriod,
        vehicleCategoryGroup: vehicleCategoryGroup,
        vehicleType : vehicleType
    }).toString();

    const response = await fetch(`/analytics/publicdashboard/vahandashboard/vahanYearWiseRegistrationComparisonChart?${queryString}`, {
        method: 'GET'
    });
    const data = await response.json();

    const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const datasets = [];

    const brightColors = ['#B1AFFF', '#FF9811', '#FF4069'];
    let i = 0;
    for (const [year, counts] of Object.entries(data)) {
        datasets.push({
            label: year,
            data: counts,
            backgroundColor: brightColors[i % brightColors.length],
            borderWidth: 1
        });
        i++;
        if (i === 3) break;
    }

    const ctx = document.getElementById('registrationLineChartView');
    if (registrationLineChartsComparison) {
        registrationLineChartsComparison.destroy();
    }
    registrationLineChartsComparison = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: datasets
        },
        options: {
            maintainAspectRatio: false,
            responsive: true,
            plugins: {
                legend: {
                    position: 'bottom',
                },
                labels: {
                    padding: 20,
                    usePointStyle: true
                }
            },
            scales: {
                x: {
                  grid: {
                    display: false,
                  },
                },
                y: {
                  grid: {
                    display: false,
                  },
                },
            },
        },
        plugins: [
            {
                id: 'noDataMessage',
                beforeDraw: (chart) => {
                    const hasData = chart.data.datasets.some(dataset => dataset.data.length > 0);
                    if (!hasData) {
                        const { width, height, ctx } = chart;
                        ctx.save();
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.font = '16px Arial';
                        ctx.fillStyle = '#666';
                        ctx.fillText('No Data Available', width / 2, height / 2);
                        ctx.restore();
                    }
                }
            }
        ]
    });
    $('#registrationLineChartLoaderView').hide();
    $('#registrationLineChartView').show();
    ctx.addEventListener("dblclick", () => {
        registrationLineChartViewm(labels, datasets);
    });
}

function registrationLineChartViewm(labels, datasets) {
    const existingModal = document.getElementById("registrationLineChartViewmodal");
    if (existingModal) {
        document.body.removeChild(existingModal);
    }

    const modal = document.createElement("div");
    modal.id = "registrationLineChartViewmodal";
    modal.style.position = "fixed";
    modal.style.top = "50%";
    modal.style.left = "50%";
    modal.style.transform = "translate(-50%, -50%)";
    modal.style.backgroundColor = "#fff";
    modal.style.boxShadow = "0 0 10px rgba(0, 0, 0, 0.5)";
    modal.style.padding = "20px";
    modal.style.borderRadius = "10px";
    modal.style.zIndex = "1000";
    modal.style.maxHeight = "80vh";
    modal.style.overflowY = "auto";

    const heading = document.createElement("h3");
    heading.textContent = "Trend of Vehicle Registration";
    heading.style.marginBottom = "15px";
    heading.style.color = "#333";
    heading.style.textAlign = "center";
    modal.appendChild(heading);

    const table = document.createElement("table");
    table.style.width = "150vh";
    table.style.borderCollapse = "collapse";
    table.style.marginBottom = "20px";

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");
    const headers = ["Month", ...datasets.map(ds => ds.label)];
    headers.forEach(header => {
        const th = document.createElement("th");
        th.style.border = "1px solid #ddd";
        th.style.padding = "8px";
        th.style.backgroundColor = "#f2f2f2";
        th.style.textAlign = "left";
        th.textContent = header;
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    labels.forEach((label, index) => {
        const row = document.createElement("tr");

        const categoryCell = document.createElement("td");
        categoryCell.style.border = "1px solid #ddd";
        categoryCell.style.padding = "8px";
        categoryCell.textContent = label;
        row.appendChild(categoryCell);

        datasets.forEach(dataset => {
            const valueCell = document.createElement("td");
            valueCell.style.border = "1px solid #ddd";
            valueCell.style.padding = "8px";
            valueCell.textContent = dataset.data[index].toLocaleString() || 0;
            row.appendChild(valueCell);
        });

        tbody.appendChild(row);
    });
    table.appendChild(tbody);

    modal.appendChild(table);

    const closeButton = document.createElement("button");
    closeButton.textContent = "Close";
    closeButton.style.backgroundColor = "#ff4d4d";
    closeButton.style.color = "#fff";
    closeButton.style.border = "none";
    closeButton.style.padding = "10px 20px";
    closeButton.style.borderRadius = "5px";
    closeButton.style.cursor = "pointer";
    closeButton.style.display = "block";
    closeButton.style.margin = "10px auto 0";
    closeButton.addEventListener("click", () => {
        document.body.removeChild(modal);
    });
    modal.appendChild(closeButton);

    document.body.appendChild(modal);
}
