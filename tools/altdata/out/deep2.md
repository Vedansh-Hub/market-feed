# Alt-data round 4: dashboard APIs (from GitHub)

## https://cea.nic.in/?lang=en
HTTP 200 214835 bytes text/html;charset=UTF-8
```
    let hasCache = false;
	        try {
	            const cached = localStorage.getItem(cacheKey);
	            if (cached) {
	                drawDemandChart(JSON.parse(cached), backendDate);
	                hasCache = true;
	            }
	        } catch (e) {}
	
	        if (!hasCache) {
	            container.innerHTML = '<div class="loading">Loading chart data...</div>';
	        }
	    }
	
	    // 2. Fetch fresh data in the background
	    const apiUrl = baseUrl + '/api/merit-india/demand-met?date=' + encodeURIComponent(backendDate);
	
	    $.ajax({
	        url: apiUrl,
	        type: 'GET',
	        dataType: 'json',
	        timeout: 30000,
	        success: function(response) {
	            if (!response || response.length === 0) {
	                handleDemandFailure();
	                if (!demandChart) {
	                    container.innerHTML = '<div class="error-msg">No Demand Met data available for selected date</div>';
	                }
	                return;
	            }
	
	            try { localStorage.setItem(cacheKey, JSON.stringify(response)); } catch (e) {}
	
	            demandFailCount = 0;
	            if (demandRemoved) {
	                demandRemoved = false;
	                restoreCarouselSlide('demand_met_chart', demandSlideState);
	            }
	
	            drawDemandChart(response, backendDat
---
let hasCache = false;
	        try {
	            const cached = localStorage.getItem(cacheKey);
	            if (cached) {
	                drawGenerationChart(JSON.parse(cached), backendDate);
	                hasCache = true;
	            }
	        } catch (e) {}
	
	        if (!hasCache) {
	            container.innerHTML = '<div class="loading">Loading chart data...</div>';
	        }
	    }
	
	    // 2. Fetch fresh data in the background
	    const apiUrl = baseUrl + '/api/merit-india/generation?date=' + encodeURIComponent(backendDate);
	
	    $.ajax({
	        url: apiUrl,
	        type: 'GET',
	        dataType: 'json',
	        timeout: 30000,
	        success: function(response) {
	            if (!response || response.length === 0) {
	                handleGenerationFailure();
	                if (!generationChart) {
	                    container.innerHTML = '<div class="error-msg">No data available for selected date</div>';
	                }
	                return;
	            }
	
	            try { localStorage.setItem(cacheKey, JSON.stringify(response)); } catch (e) {}
	
	            generationFailCount = 0;
	            if (generationRemoved) {
	                generationRemoved = false;
	                restoreCarouselSlide('generation_chart', generationSlideState);
	            }
	
	            drawGenerationChart(res
---
});
	}
	
	// ============================================================
	// PEAK DEMAND vs PEAK DEMAND MET
	// ============================================================
	function loadPeakDemandChart() {
	
	    $("#peak_demand_chart").html(
	        '<div class="loading">' +
	        '<div class="spinner-border text-primary"></div>' +
	        '<p class="mt-2">Loading Peak Demand data...</p>' +
	        '</div>'
	    );
	
	    $.ajax({
	        url: baseUrl + "/api/dashboard/peak-demand",
	        type: "GET",
	        success: function (response) {
	            peakDemandChartData = response; // cached for carousel replay
	            drawPeakDemandChart(response);
	        },
	        error: function (xhr) {
	            console.log(xhr);
	            $("#peak_demand_chart").html(
	                "<div style='padding:100px;text-align:center;color:red;'>Unable to load Peak Demand data.</div>"
	            );
	        }
	    });
	}
	
	function drawPeakDemandChart(response) {
	
	    var container = document.getElementById('peak_demand_chart');
	    if (!container) return;
	
	    var monthSpan = document.getElementById('peakDemandMonthYear');
	    if (monthSpan) {
	        monthSpan.textContent = formatMonthYear(response.month);
	    }
	
	    safeDestroyChart(peakDemandChartInstance);
	    peakDemandChartInstance = null;
	
	    var
---
// ============================================================
	// ENERGY REQUIREMENT vs ENERGY SUPPLIED
	// ============================================================
	function loadEnergySupplyChart() {
	
	    $("#energy_supply_chart").html(
	        '<div class="loading">' +
	        '<div class="spinner-border text-primary"></div>' +
	        '<p class="mt-2">Loading Energy Supply data...</p>' +
	        '</div>'
	    );
	
	    $.ajax({
	        url: baseUrl + "/api/dashboard/energy-supply-position",
	        type: "GET",
	        success: function (response) {
	            energySupplyChartData = response;
	            drawEnergySupplyChart(response);
	        },
	        error: function (xhr) {
	            console.log(xhr);
	            $("#energy_supply_chart").html(
	                "<div style='padding:100px;text-align:center;color:red;'>Unable to load Energy Supply data.</div>"
	            );
	        }
	    });
	}
	
	function drawEnergySupplyChart(response) {
	
	    var container = document.getElementById('energy_supply_chart');
	    if (!container) return;
	
	    var monthSpan = document.getElementById("energySupplyMonthYear");
	    if (monthSpan) {
	        monthSpan.textContent = formatMonthYear(response.month);
	    }
	
	    safeDestroyChart(energySupplyChartInstance);
	    energySupplyChartInstance = null;
	
	    var 
```

## https://cea.nic.in/api/merit-india/demand-met?date=2026-12-18
HTTP 200 57281 bytes application/json
```
[{"nameOfData":null,"timeStamp":"2026-12-17T18:30:00.229Z","valueOfData":172477},{"nameOfData":null,"timeStamp":"2026-12-17T18:32:00.138Z","valueOfData":172477},{"nameOfData":null,"timeStamp":"2026-12-17T18:34:00.156Z","valueOfData":172097},{"nameOfData":null,"timeStamp":"2026-12-17T18:36:00.143Z","valueOfData":170871},{"nameOfData":null,"timeStamp":"2026-12-17T18:38:00.130Z","valueOfData":171141},{"nameOfData":null,"timeStamp":"2026-12-17T18:40:00.246Z","valueOfData":171143},{"nameOfData":null,"timeStamp":"2026-12-17T18:42:00.150Z","valueOfData":171143},{"nameOfData":null,"timeStamp":"2026-12-17T18:44:00.132Z","valueOfData":171311},{"nameOfData":null,"timeStamp":"2026-12-17T18:46:00.141Z","valueOfData":171158},{"nameOfData":null,"timeStamp":"2026-12-17T18:48:00.132Z","valueOfData":171132},{"nameOfData":null,"timeStamp":"2026-12-17T18:50:00.508Z","valueOfData":170983},{"nameOfData":null,"timeStamp":"2026-12-17T18:52:00.198Z","valueOfData":170983},{"nameOfData":null,"timeStamp":"2026-12-17T18:54:00.148Z","valueOfData":170956},{"nameOfData":null,"timeStamp":"2026-12-17T18:56:00.126Z","valueOfData":170480},{"nameOfData":null,"timeStamp":"2026-12-17T18:58:00.197Z","valueOfData":170332}
```

## https://cea.nic.in/api/merit-india/demand-met?date=18-12-2026
FAILED <HTTPError 400: ''> b'<!DOCTYPE html>\r\n<html lang="hi">\r\n\r\n<head>\r\n\t<meta charset="UTF-8">\r\n\t<meta name="description" content="Central Electricity Authority (CEA), Ministry of Power, Government of India.">\r\n<meta name="keywords" content="Central Electricity Authority, CEA India, CEA Government of India, Ministry of Power'

## https://cea.nic.in/api/merit-india/demand-met?date=18/12/2026
FAILED <HTTPError 400: ''> b'<!DOCTYPE html>\r\n<html lang="hi">\r\n\r\n<head>\r\n\t<meta charset="UTF-8">\r\n\t<meta name="description" content="Central Electricity Authority (CEA), Ministry of Power, Government of India.">\r\n<meta name="keywords" content="Central Electricity Authority, CEA India, CEA Government of India, Ministry of Power'

## https://cea.nic.in/api/merit-india/generation?date=2026-12-18
HTTP 200 397095 bytes application/json
```
[{"nameOfData":"SOLAR GENERATION","timeStamp":"2026-12-17T18:30:00.229Z","valueOfData":0},{"nameOfData":"GAS GENERATION","timeStamp":"2026-12-17T18:30:00.229Z","valueOfData":1505},{"nameOfData":"WIND GENERATION","timeStamp":"2026-12-17T18:30:00.229Z","valueOfData":9795},{"nameOfData":"NUCLEAR GENERATION","timeStamp":"2026-12-17T18:30:00.229Z","valueOfData":5378},{"nameOfData":"THERMAL GENERATION","timeStamp":"2026-12-17T18:30:00.229Z","valueOfData":151076},{"nameOfData":"HYDRO GENERATION","timeStamp":"2026-12-17T18:30:00.229Z","valueOfData":5645},{"nameOfData":"WIND GENERATION","timeStamp":"2026-12-17T18:32:00.138Z","valueOfData":9795},{"nameOfData":"HYDRO GENERATION","timeStamp":"2026-12-17T18:32:00.138Z","valueOfData":5645},{"nameOfData":"SOLAR GENERATION","timeStamp":"2026-12-17T18:32:00.138Z","valueOfData":0},{"nameOfData":"THERMAL GENERATION","timeStamp":"2026-12-17T18:32:00.138Z","valueOfData":151076},{"nameOfData":"NUCLEAR GENERATION","timeStamp":"2026-12-17T18:32:00.138Z","valueOfData":5378},{"nameOfData":"GAS GENERATION","timeStamp":"2026-12-17T18:32:00.138Z","valueOfData":1505},{"nameOfData":"THERMAL GENERATION","timeStamp":"2026-12-17T18:34:00.156Z","valueOfData":150877}
```

## https://cea.nic.in/api/dashboard/peak-demand
HTTP 200 1182 bytes application/json
```
{"month":"10-2026","categories":["Chandigarh","Delhi","Haryana","Himachal Pradesh","UT of J&K and Ladakh","Punjab","Rajasthan","Uttar Pradesh","Uttarakhand","Chhattisgarh","Gujarat","Madhya Pradesh","Maharashtra","Dadra & Nagar Haveli and Daman & Diu","Goa","Andhra Pradesh","Telangana","Karnataka","Kerala","Tamil Nadu","Puducherry","Lakshadweep","Bihar","DVC","Jharkhand","Odisha","West Bengal","Sikkim","Andaman & Nicobar","Arunachal Pradesh","Assam","Manipur","Meghalaya","Mizoram","Nagaland","Tripura"],"series1Name":"Peak Demand (MW)","series1Data":[319.00,6477.00,12797.00,2060.00,3081.00,15074.00,16828.00,26414.00,2595.00,6664.00,29822.00,17671.00,33063.00,1439.00,868.00,13943.00,20021.00,20046.00,5697.00,20555.00,564.00,13.00,8524.00,3193.00,2510.00,7348.00,11890.00,110.00,74.00,183.00,2554.00,286.00,346.00,161.00,201.00,367.00],"series2Name":"Peak Demand Met (MW)","series2Data":[319.00,6477.00,12797.00,2060.00,3081.00,15074.00,16828.00,25886.00,2465.00,6664.00,29822.00,17671.00,33051.00,1439.00,868.00,13943.00,20018.00,20046.00,5402.00,20324.00,552.00,13.00,8490.00,3185.00,2507.00,7340.00,11890.00,109.00,72.00,183.00,2554.00,261.00,346.00,160.00,201.00,366.00]}
```

## https://cea.nic.in/api/dashboard/energy-supply-position
HTTP 200 1165 bytes application/json
```
{"month":"10-2026","categories":["Chandigarh","Delhi","Haryana","Himachal Pradesh","UT of J&K and Ladakh","Punjab","Rajasthan","Uttar Pradesh","Uttarakhand","Chhattisgarh","Gujarat","Madhya Pradesh","Maharashtra","Dadra & Nagar Haveli and Daman & Diu","Goa","Andhra Pradesh","Telangana","Karnataka","Kerala","Tamil Nadu","Puducherry","Lakshadweep","Bihar","DVC","Jharkhand","Odisha","West Bengal","Sikkim","Andaman & Nicobar","Arunachal Pradesh","Assam","Manipur","Meghalaya","Mizoram","Nagaland","Tripura"],"series1Name":"Energy Requirement (MU)","series1Data":[140.00,3230.00,6167.00,1137.00,1510.00,6404.00,10107.00,13324.00,1306.00,4233.00,16475.00,10153.00,20272.00,968.00,517.00,7897.00,9708.00,9459.00,2888.00,11534.00,311.00,6.00,4507.00,2082.00,1442.00,4280.00,6868.00,31.00,39.00,98.00,1200.00,111.00,167.00,70.00,95.00,196.00],"series2Name":"Energy Supplied (MU)","series2Data":[140.00,3229.00,6167.00,1117.00,1492.00,6373.00,10107.00,13324.00,1294.00,4145.00,16422.00,10153.00,20245.00,968.00,517.00,7889.00,9675.00,9448.00,2884.00,11521.00,310.00,6.00,4496.00,2079.00,1441.00,4276.00,6859.00,31.00,39.00,98.00,1196.00,109.00,167.00,70.00,95.00,196.00]}
```

## https://cea.nic.in/api/dashboard/installed-capacity
HTTP 200 915 bytes application/json
```
{"categories":["Gujarat","Rajasthan","Maharashtra","Tamil Nadu","Uttar Pradesh","Karnataka","Madhya Pradesh","Andhra Pradesh","Chhatisgarh","Telangana","West Bengal","Odisha","Himachal Pradesh","Bihar","Punjab","Haryana","Jharkhand","Uttarakhand","Kerala","Jammu and Kashmir","Assam","Delhi","Sikkim","Arunachal Pradesh","Tripura","Meghalaya","Manipur","Ladakh","Dadra and Nagar Haveli and Daman and Diu","Mizoram","Andaman & Nicobar Islands","Puducherry","Nagaland","Goa","Chandigarh","Lakshadweep"],"data":[80285.83,65507.64,61079.14,49457.399999999994,42067.72,39313.759999999995,34194.53,33109.46,26932.03,20637.85,16050.06,13670.65,12984.76,11660.720000000001,9243.22,9117.39,8511.59,7100.040000000001,5567.35,3838.77,2613.25,2568.2,2344.67,2272.73,1134.4499999999998,395.10999999999996,164.91,1
```

## https://analytics.parivahan.gov.in/analytics/publicdashboard/vahan
HTTP 200 222493 bytes text/html;charset=utf-8
```
cript>
		

<script	src="/analytics/resources/js/chart-js/Chartmin.js"></script>

<script	src="/analytics/resources/js/chart-js/Chartjs-treemap.js"></script>

<script	src="/analytics/resources/js/analytics/public/vahan/fueltypedonutchart.js"></script>

<script	src="/analytics/resources/js/analytics/public/vahan/top5Makerchart.js"></script>

<script	src="/analytics/resources/js/analytics/public/vahan/top5chart.js"></script>

<script	src="/analytics/resources/js/analytics/public/vahan/vahanyearwiseregistrationtrend.js"></script>

<script	src="/analytics/resources/js/analytics/public/vahan/categoriesdonutchart.js"></script>

<script src="/analytics/resources/js/analytics/public/vahan/permitDashboard.js"></script>

<!-- =========================================================
     PERMIT TYPE WISE CATEGORY TABLE
     Loads the one-year Permit Type -> Permit Category table.
     ========================================================= -->

<script src="/analytics/resources/js/analytics/public/vahan/permitDashboardTable.js"></script>

<script	src="/analytics/resources/js/analytics/public/vahan/classdistribution.js"></script>

<script	src="/analytics/resources/js/analytics/public/vahan/emissionTreemap.js"></script>

<script	src="/analytics/resources/js/analytics/public/vahan/statuswisedistribution.js"></script>

<script	src="/analytics/resources/js/ana
---
Count.data('raw-value', 0);
                $revenueCount.html('0');
            }
        });
    }

    function loadTable(calendarType, stateCode, rtoCode, toYear, fromYear, vehicleClasses, vehicleMakers, vehicleSubCategories, vehicleEmissions, vehicleFuels, timePeriod, vehicleCategoryGroup, evType, vehicleStatus, vehicleOwnerType, fitnessCheck, vehicleType) {
        var archiveParams = getArchiveParams();
        $.ajax({
            url: '/analytics/publicdashboard/vahandashboard/durationWiseRegistrationTable',
            type: 'GET',
            data: {
                stateCode: stateCode,
                rtoCode: rtoCode,
                toYear: toYear,
                fromYear: fromYear,
                vehicleClasses: vehicleClasses,
                vehicleMakers: vehicleMakers,
                vehicleSubCategories: vehicleSubCategories,
                vehicleEmissions: vehicleEmissions,
                vehicleFuels: vehicleFuels,
                calendarType: calendarType,
                timePeriod: timePeriod,
                vehicleCategoryGroup: vehicleCategoryGroup,
                evType: evType,
                vehicleStatus: vehicleStatus,
                vehicleOwnerType: vehicleOwnerType,
                fitnessCheck: fitnessCheck,
                vehicleType: vehicleType,
                archiveTypeAC: archiveParams.archiveT
```

## https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/vahanyearwiseregistrationtrend
HTTP 200 239 bytes application/json
```
{"data":[3529271,6512877,6795146,7803731,8409481,9459382,10616964,11884576,11391629,16487530,15398093,21086646,23639967,26647094,29159691,32832894],"labels":[2011,2012,2013,2014,2015,2016,2017,2018,2019,2020,2021,2022,2023,2024,2025,2026]}
```

## https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/durationWiseRegistrationTable
FAILED <HTTPError 400: ''> b'<!doctype html><html lang="en"><head><title>HTTP Status 400 \xe2\x80\x93 Bad Request</title><style type="text/css">body {font-family:Tahoma,Arial,sans-serif;} h1, h2, h3, b {color:white;background-color:#525D76;} h1 {font-size:22px;} h2 {font-size:16px;} h3 {font-size:14px;} p {font-size:12px;} a {color:blac'

## https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/top5Makerchart
HTTP 200 314 bytes application/json
```
{
  "datasets" : [ {
    "backgroundColor" : "#ff7f7f",
    "data" : [ 6503288, 6056096, 4718169, 2863506, 2141997 ],
    "label" : "Vehicle Registered"
  } ],
  "labels" : [ "Hero Motocorp Ltd", "Honda Motorcycle And Scooter India (P) Ltd", "Tvs Motor Company Ltd", "Bajaj Auto Ltd", "Maruti Suzuki India Ltd" ]
}
```

## https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/categoriesdonutchart
HTTP 200 758 bytes application/json
```
{"backgroundColor":["#FFE9D0","#FFFED3","#BBE9FF","#B1AFFF","#FFA62F","#FFA38F","#03AED2","#94FFD8","#F3D0D7","#ACE1AF","#FF8E8F","#FFB996","#D0A2F7","#C3ACD0","#7EAA92",null,null],"data":[3809.0,65294.0,43570.0,17511.0,341383.0,1609.0,1459684.0,34090.0,5878471.0,86947.0,728075.0,7943.0,2493.0,472864.0,9.0,2.3651696E7,37446.0],"labels":["FOUR WHEELER (Invalid Carriage)","MEDIUM GOODS VEHICLE","TWO WHEELER(T)","TWO WHEELER (Invalid Carriage)","HEAVY GOODS VEHICLE","THREE WHEELER(NT)","THREE WHEELER(T)","HEAVY PASSENGER VEHICLE","LIGHT MOTOR VEHICLE","OTHER THAN MENTIONED ABOVE","LIGHT GOODS VEHICLE","MEDIUM MOTOR VEHICLE","HEAVY MOTOR VEHICLE","LIGHT PASSENGER VEHICLE","THREE WHEELER (Invalid Carriage)","TWO WHEELER(NT)","MEDIUM PASSENGER VEHICLE"]}
```

## https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/fueltypedonutchart
HTTP 200 945 bytes application/json
```
{"backgroundColor":["#FFE9D0","#FFFED3","#BBE9FF","#B1AFFF","#FFA62F","#FFA38F","#03AED2","#94FFD8","#F3D0D7","#ACE1AF","#FF8E8F","#FFB996","#D0A2F7","#C3ACD0","#7EAA92",null,null,null,null,null,null,null,null,null,null,null,null,null,null],"data":[277.0,5.0,338.0,504910.0,4.0,12532.0,1.0,71.0,30.0,1.0,1.0,60254.0,5307.0,167968.0,8098420.0,277496.0,2644.0,80195.0,498.0,13276.0,1081484.0,470699.0,3250043.0,18412.0,161.0,1.5748418E7,56.0,2929175.0,110218.0],"labels":["FLEX-FUEL (ETHANOL)/SH EV","FUEL CELL HYDROGEN","LNG","ELECTRIC(BOV)","FLEX-FUEL(BIO-DIESEL)","DIESEL/HYBRID","DUAL DIESEL/CNG","DUAL DIESEL/LNG","ETHANOL(E100)","PETROL/METHANOL","SOLAR","PETROL/HYBRID","PETROL/LPG","PETROL/CNG","PETROL","PETROL(E20)/HYBRID","PETROL(E20)/LPG","NOT APPLICABLE","PETROL(E20)/HYBRID/CNG","LPG ONLY","PETROL(E20)/CNG","CNG ONLY","DIESEL","FLEX-FUEL(ETHANOL)","PETROL/HYBRID/CNG","PETROL(E20)","PLUG-IN HYBRID EV","PURE EV","STRONG HYBRID EV"]}
```

## https://analytics.parivahan.gov.in/analytics/publicdashboard/vahan/revenue/dashboardcount
HTTP 200 50 bytes application/json
```
{"totalVahanRevenue":1242922883673,"success":true}
```

## https://analytics.parivahan.gov.in/analytics/resources/js/analytics/public/vahan/vahanyearwiseregistrationtrend.js
HTTP 200 14894 bytes text/javascript
```
,
    vehicleMakers,
    vehicleSubCategories,
    vehicleEmissions,
    vehicleFuels,
    timePeriod,
    vehicleCategoryGroup,
    evType,
    vehicleStatus,
    vehicleOwnerType,
    fitnessCheck,
    vehicleType,
    archiveParams
) {

    try {

        archiveParams = archiveParams || {
            archiveTypeAC: "",
            archiveTypeANC: "",
            archiveTypePA: "",
            archiveTypeTA: "",
            archiveTypeNA: ""
        };

        const queryString = new URLSearchParams({
            fromYear: fromYear || "",
            toYear: toYear || "",
            stateCode: stateCode || "",
            rtoCode: rtoCode || "",
            vehicleClasses: vehicleClasses || "",
            vehicleMakers: vehicleMakers || "",
            vehicleSubCategories: vehicleSubCategories || "",
            vehicleEmissions: vehicleEmissions || "",
            vehicleFuels: vehicleFuels || "",
            timePeriod: timePeriod || "",
            vehicleCategoryGroup: vehicleCategoryGroup || "",
            evType: evType || "",
            vehicleStatus: vehicleStatus || "",
            vehicleOwnerType: vehicleOwnerType || "",
            fitnessCheck: fitnessCheck || "",
            vehicleType: vehicleType || "",
            archiveTypeAC: archiveParams.archiveTypeAC || "",
            archiveTypeANC: archiveParams.arch
---
hicleType: vehicleType || "",
            archiveTypeAC: archiveParams.archiveTypeAC || "",
            archiveTypeANC: archiveParams.archiveTypeANC || "",
            archiveTypePA: archiveParams.archiveTypePA || "",
            archiveTypeTA: archiveParams.archiveTypeTA || "",
            archiveTypeNA: archiveParams.archiveTypeNA || ""
        }).toString();

        const response = await fetch(
            `/analytics/publicdashboard/vahandashboard/vahanyearwiseregistrationtrend?${queryString}`,
            {
                method: "GET"
            }
        );

        if (!response.ok) {
            throw new Error(
                `Year-wise registration API failed with status ${response.status}`
            );
        }

        const responseData = await response.json();

        const ctx = document.getElementById("totalRegistrations");

        if (!ctx) {
            console.error("Canvas not found: totalRegistrations");
            return;
        }

        if (totalRegistrationsChart) {
            totalRegistrationsChart.destroy();
            totalRegistrationsChart = null;
        }

        const labels = responseData.labels || [];
        const rawData = responseData.data || [];

        totalRegistrationsChart = new Chart(ctx, {
            type: "line",

            data: {
                labels: labels,
     
```

## https://esankhyiki.mospi.gov.in/llms.txt
HTTP 200 7028 bytes text/plain
```
# eSankhyiki - Ministry of Statistics and Programme Implementation

> Official statistical data portal of the Ministry of Statistics and Programme Implementation (MoSPI), Government of India.

## Official Data

- [eSankhyiki Home](https://esankhyiki.mospi.gov.in/): Official statistical data portal of MoSPI.

- [National Accounts Statistics](https://esankhyiki.mospi.gov.in/macroindicators?product=nas): Official National Accounts Statistics.

- [Consumer Price Index](https://esankhyiki.mospi.gov.in/macroindicators?product=cpi): Official Consumer Price Index.

- [Index of Industrial Production](https://esankhyiki.mospi.gov.in/macroindicators?product=iip): Official Index of Industrial Production.

- [Periodic Labour Force Survey](https://esankhyiki.mospi.gov.in/macroindicators?product=plfs): Official Periodic Labour Force Survey.

- [Annual Survey of Industries](https://esankhyiki.mospi.gov.in/macroindicators?product=asi): Official Annual Survey of Industries.

- [Household Consumption Expenditure Survey](https://esankhyiki.mospi.gov.in/macroindicators?product=hces): Official Household Consumption Expenditure Survey.

- [Multiple Indicator Survey (78th Round)](https://esankhyiki.mospi.gov.in/macroindicators?product=nss78): Official Multiple Indicator Survey (78th Round).

- [Annual Survey of Unincorporated Sector Enterprises](https://esankhyiki.mospi.gov.in/macroindicators?product=asuse): Official Annual Survey of Unincorporated Sector Enterprises.

- [Survey on AYUSH (NSS 79th Round)](https://esankhyiki.mospi.gov.in/macroindicators?product=nss79): Official Survey on AYUSH (NSS 79th Round).

- [Comprehensive Annual Modular Survey (CAMS) (NSS 79th Round)](https://esankhyiki.mospi.gov.in/macroindicators?product=nss79c): Official Comprehensive Annual Modular Survey (CAMS) (NSS 79th Round).

- [Women and Men in India](https://esankhyiki.mospi.gov.in/macroindicators?product=gender): Official Women and Men in India.

- [Energy Statistics India](https://esankhyiki.mospi.gov.in/macroindicators?product=esi): Official Energy Statistics India.

- [Environment Statistics](https://esankhyiki.mospi.gov.in/macroindicators?product=envstat): Official Environment Statistics.

- [Time Use Survey](https://esankhyiki.mospi.gov.in/macroindicators?product=tus): Official Time Use Survey.

- [Drinking Water, Sanitation, Hygiene and Housing Condition in India (NSS 76th Round)](https://esankhyiki.mospi.gov.in/macroindicators?product=nss76): Official Drinking Water, Sanitation, Hygiene and Housing Condition in India (NSS 76th Round).

- [Persons with Disabilities in India (NSS 76th Round)](https://esankhyiki.mospi.gov.in/macroindicators?product=nss76c): Official Persons with Disabilities in India (NSS 76th Round).

- [Household Social Consumption on Education in India (NSS 75th Round)](https://esankhyiki.mospi.gov.in/macroindicators?product=nss75e): Official Household Social Consumption on Education in India (NSS 75th Round).

- [Health in India (NSS 75th Round)](https://esankh
```

## https://npp.gov.in/resources/bmap/js/web-db.js
HTTP 200 8070 bytes text/javascript
```

var home_url = null; 
var dashDB = null;
var dashDB_Size =  (7 * 1024 * 1024); // 5 MB

var bMap = new Map();
var map, stateQuery,stateQueryTask,  zoneQuery,zoneQueryTask;


!function(){
	var web_db={};


	web_db.get_all_india_cp_data = function()
	{   
		//debugger;
		try
	 	{
			$.ajax({
				url : home_url+'dashBoard/getBMapData',
				type : 'GET',
				contentType : 'application/json; charset=utf-8',
				dataType : 'json',
				data : {
					ID : 'IND',
				},
				success : function(dataD) 
				{
					localStorage.setItem("bmap_data", dojo.toJson(dataD));
					
					setTimeout(  function()
							{ 
								$( "a" ).removeClass( "noclick" );
								$( "#upload_text" ).show();
								$( "#upload_image" ).hide();
							
							} , 200);
				
				
					/*
					$.ajax({
						url : home_url+'dashBoard/getAllZone',
						type : 'GET',
						contentType : 'application/json; charset=utf-8',
						dataType : 'json',
						data : {
							ID : 'IND',
						},
						success : function(dataCP) 
						{
							localStorage.setItem("data_cp", dojo.toJson(dataCP));
							
							setTimeout(  function()
									{ 
										$( "a" ).removeClass( "noclick" );
										$( "#upload_text" ).show();
										$( "#upload_image" ).hide();
									
									} , 10);
						}
					});	
					*/			
				}
			});
	 	    	
	 	}catch(err){alert(err);} 
	}	
	
	
 	
    /****** Akash 1
	require([
	 		"esri/map",
	 		"esri/tasks/query", 
	 		"esri/tasks/QueryTask",

	 		"dojo/domReady!" ],

	 			      
	 		function( Map,  Query, QueryTask  ) 
	   		{  
        	//stateQueryTask = new esri.tasks.QueryTask(stateArcUrl+"/0?Token="+stateArcKey, {outFields:["*"]});
        	stateQueryTask = new esri.tasks.QueryTask(stateArcUrl+"/0?Token="+stateArcKey);// 0->State 1->District
			stateQuery = new esri.tasks.Query();
			     	stateQuery.where = "1=1";
			     	stateQuery.returnGeometry = true;
			     	stateQuery.outFields = ["*"];
		    }
	);
	*/
	
	
	/**********************************************************/
	
	web_db.get_state_geometry = function(state_geometry_flag,  callback )
	{   
		if(state_geometry_flag)
		{
			stateQueryTask.execute(stateQuery, function(fset) 
			{   
				try
				{ 
					//debugger;
					callback(0, 'all state geometry', dojo.toJson(fset.toJson())   );
	   
				}catch(err){alert(err);}
				
			});
		}
		else
		{
			callback(0, 'all state geometry',  l
```

## https://www.iexindia.com/market-data/day-ahead-market/market-snapshot
HTTP 200 254959 bytes text/html; charset=utf-8
```
padding:6px 8px;border-radius:4px;-webkit-transition:background-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,box-shadow 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,border-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms;transition:background-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,box-shadow 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,border-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms;color:#27447F;text-transform:capitalize;font-size:16px;text-wrap:nowrap;height:100%;margin-right:32px;}.mui-1fnli93:hover{-webkit-text-decoration:none;text-decoration:none;background-color:rgba(39, 68, 127, 0.04);}@media (hover: none){.mui-1fnli93:hover{background-color:transparent;}}.mui-1fnli93.Mui-disabled{color:rgba(0, 0, 0, 0.26);}.mui-sxjd1w{display:-webkit-inline-box;display:-webkit-inline-flex;display:-ms-inline-flexbox;display:inline-flex;-webkit-align-items:center;-webkit-box-align:center;-ms-flex-align:center;align-items:center;-webkit-box-pack:center;-ms-flex-pack:center;-webkit-justify-content:center;justify-content:center;position:relative;box-sizing:border-box;-webkit-tap-highlight-color:transparent;background-color:transparent;outline:0;border:0;margin:0;border-radius:0;padding:0;cursor:pointer;-webkit-user-select:none;-moz-user-select:none;-ms-user-select:none;user-select:none;vertical-align:middle;-
---
padding:6px 8px;border-radius:4px;-webkit-transition:background-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,box-shadow 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,border-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms;transition:background-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,box-shadow 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,border-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms,color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms;color:#27447F;text-transform:capitalize;font-size:16px;text-wrap:nowrap;height:100%;margin-right:32px;}.mui-sxjd1w::-moz-focus-inner{border-style:none;}.mui-sxjd1w.Mui-disabled{pointer-events:none;cursor:default;}@media print{.mui-sxjd1w{-webkit-print-color-adjust:exact;color-adjust:exact;}}.mui-sxjd1w:hover{-webkit-text-decoration:none;text-decoration:none;background-color:rgba(39, 68, 127, 0.04);}@media (hover: none){.mui-sxjd1w:hover{background-color:transparent;}}.mui-sxjd1w.Mui-disabled{color:rgba(0, 0, 0, 0.26);}.mui-pt151d{display:inherit;margin-right:-4px;margin-left:8px;}.mui-pt151d>*:nth-of-type(1){font-size
```
