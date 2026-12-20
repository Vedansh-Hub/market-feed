# Round 5
demand 2026-12-19: 693 pts first 2026-12-18T18:30:00.307Z last 2026-12-19T18:28:00.131Z max 250089 mean 204026.68253968254
demand 2026-06-15: 0 pts first - last - max - mean -
demand 2025-12-18: 0 pts first - last - max - mean -
demand 2024-12-18: 0 pts first - last - max - mean -
demand 2023-12-18: 0 pts first - last - max - mean -
demand 2022-01-10: 0 pts first - last - max - mean -
generation names: {'GAS GENERATION': (716, 2529), 'NUCLEAR GENERATION': (716, 5366), 'SOLAR GENERATION': (716, 26150), 'WIND GENERATION': (716, 5990), 'THERMAL GENERATION': (716, 156499), 'HYDRO GENERATION': (716, 10779)}

PPAC https://ppac.gov.in/: 200 313565 links: ['https://ppac.gov.in/archives', 'https://ppac.gov.in/download.php?file=menu/1796124665_WEB_UPLOAD_FLASH_REPORT_NOV26.pdf']

PPAC https://ppac.gov.in/consumption/products-wise: 200 246964 links: ['https://ppac.gov.in/archives', 'https://ppac.gov.in/download.php?file=menu/1796124665_WEB_UPLOAD_FLASH_REPORT_NOV26.pdf']

PPAC https://ppac.gov.in/archives: 200 236419 links: ['/archives', 'https://ppac.gov.in/archives', 'https://ppac.gov.in/archives/circular-notice', 'https://ppac.gov.in/archives/impnews', 'https://ppac.gov.in/archives/reports', 'https://ppac.gov.in/archives/rti', 'https://ppac.gov.in/download.php?file=menu/1796124665_WEB_UPLOAD_FLASH_REPORT_NOV26.pdf']

PPAC https://ppac.gov.in/reports-and-analysis/ppac-flash-report: 200 39172 links: ['https://ppac.gov.in/archives', 'https://ppac.gov.in/download.php?file=menu/1796124665_WEB_UPLOAD_FLASH_REPORT_NOV26.pdf']

PPAC https://ppac.gov.in/ppac-reports/ppac-flash-report: 200 39172 links: ['https://ppac.gov.in/archives', 'https://ppac.gov.in/download.php?file=menu/1796124665_WEB_UPLOAD_FLASH_REPORT_NOV26.pdf']

PPAC https://ppac.gov.in/archive: FAIL <HTTPError 500: 'Internal Server Error'>

VAHAN page ctx: <button class="nav-link" onclick="switchTable('quarterly')" id="quarterly-tab" data-toggle="tab" href="#quarterly" data-year-type="2">Quarterly</button>                   <button class="nav-link" onclick="switchTable('monthly')" id="monthly-tab" data-toggle="tab" href="#monthly" data-year-type="3">Monthly</button>                                                          </div>                              <div class="tab-content">                     <div class="tab-pane" id="monthly">                         <div class="table-wrapper">                             <table class="data-table table table-striped">                                 <thead>                                      <tr>                                         <th>Month-Year</th>                            

VAHAN page ctx: al(),             vehicleClass: $('#vehicleClass').val(),             vehicleMaker: $('#vehicleMaker').val(),             vehicleSubCategory: $('#vehicleSubCategory').val(),             vehicleEmission: $('#vehicleEmission').val(),             vehicleFuel: $('#vehicleFuel').val(),             timePeriod: $('input[type=radio][name=yearType]:checked').val(),              vehicleCategoryGroup: $('#vehicleCategoryGroup').val(),             evType: $('#evType').val(),             vehicleStatus: $('#vehicleStatus').val(),             vehicleOwnerType: $('#vehicleOwnerType').val(),             fitnessCheck: $('#fitnessCheck').val(),             vehicleType: $('#vehicleType').val(),             archiveParams: getArchiveParams(),             viewModes: $('#dropdown').val()         };

VAHAN page ctx: ar: p.toYear,             fromYear: p.fromYear,             vehicleClasses: p.vehicleClass,             vehicleMakers: p.vehicleMaker,             vehicleSubCategories: p.vehicleSubCategory,             vehicleEmissions: p.vehicleEmission,             vehicleFuels: p.vehicleFuel,             timePeriod: p.timePeriod,                          vehicleCategoryGroup: p.vehicleCategoryGroup,             evType: p.evType,             vehicleStatus: p.vehicleStatus,             vehicleOwnerType: p.vehicleOwnerType,             fitnessCheck: p.fitnessCheck,             vehicleType: p.vehicleType,             archiveTypeAC: p.archiveParams.archiveTypeAC,             archiveTypeANC: p.archiveParams.archiveTypeANC,             archiveTypePA: p.archiveParams.archiveTypePA,           

VAHAN page ctx:              fromYear: p.fromYear,             vehicleClasses: p.vehicleClass,             vehicleMakers: p.vehicleMaker,             vehicleSubCategories: p.vehicleSubCategory,             vehicleEmissions: p.vehicleEmission,             vehicleFuels: p.vehicleFuel,             timePeriod: p.timePeriod,                          vehicleCategoryGroup: p.vehicleCategoryGroup,             evType: p.evType,             vehicleStatus: p.vehicleStatus,             vehicleOwnerType: p.vehicleOwnerType,             fitnessCheck: p.fitnessCheck,             vehicleType: p.vehicleType,             archiveTypeAC: p.archiveParams.archiveTypeAC,             archiveTypeANC: p.archiveParams.archiveTypeANC,             archiveTypePA: p.archiveParams.archiveTypePA,             archiveTypeT

VAHAN page ctx:              type: 'GET',             dataType: 'json',             traditional: true,             data: {                 stateCode: p.stateCode || '',                 rtoCode: p.rtoCode || 0,                 fromYear: p.fromYear || 0,                 toYear: p.toYear || 0,                 timePeriod: p.timePeriod || 2,                 vehicleType: p.vehicleType || '',                 vehicleClasses: p.vehicleClass || [],                 vehicleSubCategories: p.vehicleSubCategory || []             },             success: function (response) {                 let rawRevenue = 0;                  if (response && response.totalVahanRevenue !== undefined &&                         response.totalVahanRevenue !== null) {                     rawRevenue = Number(response.totalVa

VAHAN page ctx: ype: 'GET',             dataType: 'json',             traditional: true,             data: {                 stateCode: p.stateCode || '',                 rtoCode: p.rtoCode || 0,                 fromYear: p.fromYear || 0,                 toYear: p.toYear || 0,                 timePeriod: p.timePeriod || 2,                 vehicleType: p.vehicleType || '',                 vehicleClasses: p.vehicleClass || [],                 vehicleSubCategories: p.vehicleSubCategory || []             },             success: function (response) {                 let rawRevenue = 0;                  if (response && response.totalVahanRevenue !== undefined &&                         response.totalVahanRevenue !== null) {                     rawRevenue = Number(response.totalVahanRevenue); 

VAHAN page ctx:  });                  $revenueCount.data('raw-value', 0);                 $revenueCount.html('0');             }         });     }      function loadTable(calendarType, stateCode, rtoCode, toYear, fromYear, vehicleClasses, vehicleMakers, vehicleSubCategories, vehicleEmissions, vehicleFuels, timePeriod, vehicleCategoryGroup, evType, vehicleStatus, vehicleOwnerType, fitnessCheck, vehicleType) {         var archiveParams = getArchiveParams();         $.ajax({             url: '/analytics/publicdashboard/vahandashboard/durationWiseRegistrationTable',             type: 'GET',             data: {                 stateCode: stateCode,                 rtoCode: rtoCode,                 toYear: toYear,                 fromYear: fromYear,                 vehicleClasses: vehicleClass

VAHAN page ctx: ehicleMakers, vehicleSubCategories, vehicleEmissions, vehicleFuels, timePeriod, vehicleCategoryGroup, evType, vehicleStatus, vehicleOwnerType, fitnessCheck, vehicleType) {         var archiveParams = getArchiveParams();         $.ajax({             url: '/analytics/publicdashboard/vahandashboard/durationWiseRegistrationTable',             type: 'GET',             data: {                 stateCode: stateCode,                 rtoCode: rtoCode,                 toYear: toYear,                 fromYear: fromYear,                 vehicleClasses: vehicleClasses,                 vehicleMakers: vehicleMakers,                 vehicleSubCategories: vehicleSubCategories,                 vehicleEmissions: vehicleEmissions,                 vehicleFuels: vehicleFuels,                 calen
vahan js: ['/analytics/resources/js/analytics/public/vahan/fueltypedonutchart.js', '/analytics/resources/js/analytics/public/vahan/top5Makerchart.js', '/analytics/resources/js/analytics/public/vahan/top5chart.js', '/analytics/resources/js/analytics/public/vahan/vahanyearwiseregistrationtrend.js', '/analytics/resources/js/analytics/public/vahan/categoriesdonutchart.js', '/analytics/resources/js/analytics/public/vahan/permitDashboard.js', '/analytics/resources/js/analytics/public/vahan/permitDashboardTable.js', '/analytics/resources/js/analytics/public/vahan/classdistribution.js', '/analytics/resources/js/analytics/public/vahan/emissionTreemap.js', '/analytics/resources/js/analytics/public/vahan/statuswisedistribution.js', '/analytics/resources/js/analytics/public/vahan/top5transactionstaterto.js', '/analytics/resources/js/analytics/public/vahan/top5revenuestaterto.js', '/analytics/resources/js/analytics/public/vahan/revenueLineChartComparison.js', '/analytics/resources/js/analytics/public/vahan/transactionLineChartComparison.js', '/analytics/resources/js/analytics/public/vahan/revenueLineChartComparisonView.js', '/analytics/resources/js/analytics/public/vahan/permitLineChartComparisonView.js', '/analytics/resources/js/analytics/public/vahan/transactionLineChartComparisonView.js', '/analytics/resources/js/analytics/public/vahan/registrationLineChartComparisonView.js', '/analytics/resources/js/analytics/public/vahan/vehicleRegistrationForecast.js']

--- /analytics/resources/js/analytics/public/vahan/revenueLineChartComparison.js
 let revenueLineCharts = null;

let revenueCompleteYearData = {};
let revenueAvailableYears = [];
let revenueCurrentPage = 0;
let revenueRequestSequence = 0;
let revenueResizeTimer = null;

const REVENUE_PAGE_SIZE = 5;

const REVENUE_MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr',
    'May', 'Jun', 'Jul', 'Aug',
    'Sep', 'Oct', 'Nov', 'Dec'
];

const REVENUE_LINE_COLORS = [
    '#2563EB',
    '#DC2626',
    '#16A34A',
    '#D97706',
    '#7C3AED'
];


async function fetchRevenueFeeLineChart(
    stateCode,
    rtoCode,
    toYear,
    fromYear,
    vehicleClasses,
    vehicleSubCategories,
    timePeriod,
    vehicleCategoryGroup,
    vehicleType
) {
    const requestSequence =
        ++revenueRequestSequence;

    const loader =
        document.getElementById(
            'revenueLineChartLoader'
        );

    const canvas =
        document.getElementById(
            'revenueLineChart'
        );

    if (!canvas) {
        console.error(
            'revenueLineChart canvas not found.'
        );
        return;
    }

    revenueCurrentPage = 0;
    revenueCompleteYearData = {};
    revenueAvailableYears = [];

    showRevenueLoader(
        loader,
        canvas
    );

    setRevenueNavigationLoading(true);

    try {
        const queryString =
            buildRevenueQueryString({
                fromYear: fromYear,
                toYear: toYear,
                stateCode: stateCode,
                rtoCode: rtoCode,
                vehicleClasses: vehicleClasses,
                vehicleSubCategories:
                    vehicleSubCategories,
                timePeriod: timePeriod,
                vehicleCategoryGroup:
                    vehicleCategoryGroup,
                vehicleType: vehicleType
            });

        const response = await fetch(
            `/analytics/publicdashboard/vahandashboard/revenueFeeLineChart?${queryString}`,
            {
                method: 'GET',
                headers: {
                    Accept: 'application/json'
                }
            }
        );

        if (!response.ok) {
            throw new Error(
                'Revenue chart HTTP error: ' +
                response.status
            );
        }

        const responseData =
            await response.json();

        if (
            requestSequence !==
            revenueRequestSequence
        ) {
            return;
  

--- /analytics/resources/js/analytics/public/vahan/transactionLineChartComparison.js
 let transactionLineCharts = null;

let transactionCompleteYearData = {};
let transactionAvailableYears = [];
let transactionCurrentPage = 0;
let transactionRequestSequence = 0;
let transactionResizeTimer = null;

const TRANSACTION_PAGE_SIZE = 5;

const TRANSACTION_MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr',
    'May', 'Jun', 'Jul', 'Aug',
    'Sep', 'Oct', 'Nov', 'Dec'
];

const TRANSACTION_LINE_COLORS = [
    '#2563EB',
    '#DC2626',
    '#16A34A',
    '#D97706',
    '#7C3AED'
];


async function fetchTransactionLineChart(
    stateCode,
    rtoCode,
    toYear,
    fromYear,
    vehicleClasses,
    vehicleSubCategories,
    timePeriod,
    vehicleCategoryGroup,
    vehicleType
) {
    const requestSequence =
        ++transactionRequestSequence;

    const loader =
        document.getElementById(
            'transactionLineChartLoader'
        );

    const canvas =
        document.getElementById(
            'transactionLineChart'
        );

    if (!canvas) {
        console.error(
            'transactionLineChart canvas not found.'
        );
        return;
    }

    transactionCurrentPage = 0;
    transactionCompleteYearData = {};
    transactionAvailableYears = [];

    showTransactionLoader(
        loader,
        canvas
    );

    setTransactionNavigationLoading(true);

    try {
        const queryString =
            buildTransactionQueryString({
                fromYear: fromYear,
                toYear: toYear,
                stateCode: stateCode,
                rtoCode: rtoCode,
                vehicleClasses: vehicleClasses,
                vehicleSubCategories:
                    vehicleSubCategories,
                timePeriod: timePeriod,
                vehicleCategoryGroup:
                    vehicleCategoryGroup,
                vehicleType: vehicleType
            });

        const response = await fetch(
            `/analytics/publicdashboard/vahandashboard/transactionLineChart?${queryString}`,
            {
                method: 'GET',
                headers: {
                    Accept: 'application/json'
                }
            }
        );

        if (!response.ok) {
            throw new Error(
                'Transaction chart HTTP error: ' +
                response.status
            );
        }

        const responseData =
            await response.json();

        if (
            requestSequ
trend ?fromYear=2026&toYear=2026&timePeriod=M FAIL <HTTPError 400: ''>
trend ?timePeriod=M FAIL <HTTPError 400: ''>
trend ?fromYear=2025&toYear=2026 b'{"data":[3519187,6510640,6792856,7801213,8406823,9456173,10611780,11878291,11382621,16477617,15382146,21079859,23638676,26644387,29160228,32897189],"labels":[2011,2012,2013,2014,2015,2016,2017,2018,2019,2020,2021,2022,2023,2024,2025,2026]}'
trend ?fromYear=2026&toYear=2026&vehicleFuels=ELECTRIC(BOV) b'{"data":[6568,5501,2711,2350,7731,49454,85715,129394,165488,124988,338949,1054470,1580099,1532191,790995,505909],"labels":[2011,2012,2013,2014,2015,2016,2017,2018,2019,2020,2021,2022,2023,2024,2025,2026]}'
duration ?timePeriod=M FAIL <HTTPError 400: ''>
duration ?selectedYear=2026&timePeriod=M FAIL <HTTPError 400: ''>
duration ?fromYear=2026&toYear=2026&timePeriod=Monthly FAIL <HTTPError 400: ''>
ewb ewb-data-2018-19.xlsx 200 45127 b'PK'
ewb ewb-data-2022-23.xlsx 200 61024 b'PK'
ewb ewb-data-2024-25.xlsx 200 64909 b'PK'
