# Round 7
cookies: ['JSESSIONID', 'analytics_sh_cok']
DUR {} FAIL <HTTPError 400: ''> b'Report</p><p><b>Description</b> The server cannot or will not process the request due to something that is perceived to be a client error (e.g., malformed request syntax, invalid request message framing, or deceptive request routing).</p><hr class="line" /><h3>Apache Tomcat/9.0.91</h3></body></html>'
DUR {'timePeriod': '0'} FAIL <HTTPError 400: ''> b'Report</p><p><b>Description</b> The server cannot or will not process the request due to something that is perceived to be a client error (e.g., malformed request syntax, invalid request message framing, or deceptive request routing).</p><hr class="line" /><h3>Apache Tomcat/9.0.91</h3></body></html>'
DUR {'timePeriod': '2'} FAIL <HTTPError 400: ''> b'Report</p><p><b>Description</b> The server cannot or will not process the request due to something that is perceived to be a client error (e.g., malformed request syntax, invalid request message framing, or deceptive request routing).</p><hr class="line" /><h3>Apache Tomcat/9.0.91</h3></body></html>'
DUR {'timePeriod': '3'} FAIL <HTTPError 400: ''> b'Report</p><p><b>Description</b> The server cannot or will not process the request due to something that is perceived to be a client error (e.g., malformed request syntax, invalid request message framing, or deceptive request routing).</p><hr class="line" /><h3>Apache Tomcat/9.0.91</h3></body></html>'
DUR {'calendarType': '1', 'timePeriod': '0'} FAIL <HTTPError 400: ''> b'Report</p><p><b>Description</b> The server cannot or will not process the request due to something that is perceived to be a client error (e.g., malformed request syntax, invalid request message framing, or deceptive request routing).</p><hr class="line" /><h3>Apache Tomcat/9.0.91</h3></body></html>'
DUR {'rtoCode': '', 'timePeriod': ''} FAIL <HTTPError 400: ''> b'Report</p><p><b>Description</b> The server cannot or will not process the request due to something that is perceived to be a client error (e.g., malformed request syntax, invalid request message framing, or deceptive request routing).</p><hr class="line" /><h3>Apache Tomcat/9.0.91</h3></body></html>'

PARAMS function getCommonParams() {
        return {
            stateCode: $('#stateCode').val(),
            rtoCode: $('#rtoCode').val(),
            toYear: $('#toYear').val(),
            fromYear: $('#fromYear').val(),
            vehicleClass: $('#vehicleClass').val(),
            vehicleMaker: $('#vehicleMaker').val(),
            vehicleSubCategory: $('#vehicleSubCategory').val(),
            vehicleEmission: $('#vehicleEmission').val(),
            vehicleFuel: $('#vehicleFuel').val(),
            timePeriod: $('input[type=radio][name=yearType]:checked').val(),
             vehicleCategoryGroup: $('#vehicleCategoryGroup').val(),
            evType: $('#evType').val(),
            vehicleStatus: $('#vehicleStatus').val(),
            vehicleOwnerType: $('#vehicleOwnerType').val(),
            fitnessCheck: $('#fitnessCheck').val(),
            vehicleType: $('#vehicleType').val(),
            archiveParams: getArchiveParams(),
            viewModes: $('#dropdown').val()
        };
    }

    function setFromToYearText(fromYear, toYear) {
        if (fromYear === toYear) {
            $('.fromtoyear').html('(' + fromYear + ')');
        } else {
            $('.fromtoyear').html('(' + fromYear + '-' + toYear + ')');
        }
    }

    function loadDashboardCount(p) {
        return $.getJSON('/analytics/publicdashboard/vahan/registration/dashboardcount', {
            stateCode: p.stateCode,
            rtoCode: p.rtoCode,
            toYear: p.toYear,
            fromYear: p.fromYear,
            vehicleClasses: p.vehicleClass,
            vehicleMakers: p.vehicleMaker,
            vehicleSubCategories: p.vehicleSubCategory,
            vehicleEmissions: p.vehicleEmission,
            vehicleFuels: p.vehicleFuel,
            timePeriod: p.timePeriod,
            
            vehicleCategoryGroup: p.vehicleCategoryGroup,
            evType: p.evType,
            vehicleStatus: p.vehicleStatus,
            vehicleOwnerType: p.vehicleOwnerType,
            fitnessCheck: p.fitnessCheck,
            vehicleType: p.vehicleType,
            archiveTypeAC: p.archiveParams.archiveTypeAC,
            archiveTypeANC: p.archiveParams.archiveTypeANC,
            archiveTypePA: p.archiveParams.archiveTypePA,
            archiveTypeTA: p.archiveParams.archiveTypeTA,
            archiveTypeNA: p.archiveParams.archiveTypeNA,
            viewModes: p.viewModes
        }, function (response) {
            if (respo

INPUT fromYear: filter-section" id="calendarDatePicker">             <div class="row" id="datepicker" data-date-format="yyyy">                 <div class="col-12 col-md-6 mb-2 mb-md-0">                     <input id="fromYear" name="fromYear" title="Registration From" onkeypress="return false;" style="font-size: 13px; border-radius: 10px; border: 1px solid #ccc;" placeholder="REGISTRATION FROM" class="form-control dpd1" type="text" value="2026" autocomplete="off"/>                                      </div>                  <div class="col-12 col-md-6">                     <input id="toYear" name="toYear" title="Registration To" onkeypress="return false;" style="font-size: 13px; border-radius: 10px; border: 1px solid #ccc;" placeholder="REGISTRATION TO" class="form-control dpd2" type="text" value

INPUT fromYear: " id="calendarDatePicker">             <div class="row" id="datepicker" data-date-format="yyyy">                 <div class="col-12 col-md-6 mb-2 mb-md-0">                     <input id="fromYear" name="fromYear" title="Registration From" onkeypress="return false;" style="font-size: 13px; border-radius: 10px; border: 1px solid #ccc;" placeholder="REGISTRATION FROM" class="form-control dpd1" type="text" value="2026" autocomplete="off"/>                                      </div>                  <div class="col-12 col-md-6">                     <input id="toYear" name="toYear" title="Registration To" onkeypress="return false;" style="font-size: 13px; border-radius: 10px; border: 1px solid #ccc;" placeholder="REGISTRATION TO" class="form-control dpd2" type="text" value="2026" autoco

INPUT toYear: ROM" class="form-control dpd1" type="text" value="2026" autocomplete="off"/>                                      </div>                  <div class="col-12 col-md-6">                     <input id="toYear" name="toYear" title="Registration To" onkeypress="return false;" style="font-size: 13px; border-radius: 10px; border: 1px solid #ccc;" placeholder="REGISTRATION TO" class="form-control dpd2" type="text" value="2026" autocomplete="off"/>                                      </div>                                     </div>             <span id="dateError" style="color:red;"></span>         </div>                  <div class="filter-section" style="display: none;">             <label>View</label>             <select id="dropdown" name="viewModes" class="form-control">      

INPUT toYear: form-control dpd1" type="text" value="2026" autocomplete="off"/>                                      </div>                  <div class="col-12 col-md-6">                     <input id="toYear" name="toYear" title="Registration To" onkeypress="return false;" style="font-size: 13px; border-radius: 10px; border: 1px solid #ccc;" placeholder="REGISTRATION TO" class="form-control dpd2" type="text" value="2026" autocomplete="off"/>                                      </div>                                     </div>             <span id="dateError" style="color:red;"></span>         </div>                  <div class="filter-section" style="display: none;">             <label>View</label>             <select id="dropdown" name="viewModes" class="form-control">                 <

INPUT yearType: </label>                            <div class="filter-section">                 <div class="radio-group">                     <div class="radio-item">                         <input type="radio" name="yearType" id="calendarYear" value="0">                         <label for="calendarYear">Calendar Year</label>                     </div>                     <!-- <div class="col-md-6" id="financialYearHeading">                         <input class="custom-control-input" type="radio" name="yearType" id="financialYear" value="1">                         <label class="" for="financialYear">Financial Year</label>                     </div> -->                     <div class="radio-item" id="asOnDateYearHeading">                         <input type="radio" name="yearType" id="asOnDat

INPUT yearType: >Calendar Year</label>                     </div>                     <!-- <div class="col-md-6" id="financialYearHeading">                         <input class="custom-control-input" type="radio" name="yearType" id="financialYear" value="1">                         <label class="" for="financialYear">Financial Year</label>                     </div> -->                     <div class="radio-item" id="asOnDateYearHeading">                         <input type="radio" name="yearType" id="asOnDateYear" value="2" checked>                          <label for="asOnDateYear">As On Date</label>                     </div>                 </div>             </div> </div>          <!-- <div class="form-group" id="financialYearDropdown">             <select id="financialYearSelect" name
CEA link: Monthly Reports -> #
CEA link: Executive Summary -> /reports/dashboardView?headingId=107&amp;subHeadingId=1003&amp;subSubHeadingId=10071&amp;title=Executive%20Summary&amp;lang=en
CEA link: Power Supply Position -> #
CEA link: Power Supply Position - Energy -> /reports/dashboardView?headingId=107&amp;subHeadingId=1003&amp;subSubHeadingId=10010&amp;title=Power%20Supply%20Position%20-%20Energy&amp;lang=en
CEA link: Power Supply Position - Peak -> /reports/dashboardView?headingId=107&amp;subHeadingId=1003&amp;subSubHeadingId=10011&amp;title=Power%20Supply%20Position%20-%20Peak&amp;lang=en
CEA link: Under-construction Renewable Energy Projects -> /reports/dashboardView?headingId=107&amp;subHeadingId=1002&amp;subSubHeadingId=10025&amp;title=Under-construction%20Renewable%20Energy%20Projects&amp;lang=en
CEA link: Tariff &amp; Duty of electricity supply in India -> /reports/dashboardView?headingId=107&amp;subHeadingId=1001&amp;subSubHeadingId=10008&amp;title=Tariff%20%26%20Duty%20of%20electricity%20supply%20in%20India&amp;lang=en
CEA link: Clean Energy and Energy Transition -> /divisionPage/510?lang=en
CEA link: Energy Storage &amp; System -> /divisionPage/509?lang=en
CEA link: Ministry of New and Renewable Energy -> https://mnre.gov.in

PPAC flash: ['https://ppac.gov.in/download.php?file=menu/1796124665_WEB_UPLOAD_FLASH_REPORT_NOV26.pdf']

PPAC ICR 2025-26: ['https://ppac.gov.in/download.php?file=menu/1795436709_ICR_Oct26.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1795436874_ICR_Oct26.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1792999237_1790073184_ICR_August_26.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1790073005_1787315734_ICR_July 26.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1787315556_ICR_June 26.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1784291336_ICR_May 26.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1781864994_ICR_April_2026.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1781872930_ICR_March 2025-26_V01.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1781873188_ICR_Feb 26.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1781873364_ICR_Jan 26.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1782123678_ICR_Nov_25.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1782123844_ICR_OCT_25.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1782123979_ICR_SEP_25.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1782124733_ICR_Aug_2025.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1782124913_ICR_Jun_2025_1.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1782125074_ICR_May_2025.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1782125537_ICR_April_2025.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1723815267_ICR_July_2024_16082024_Final.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1702557853_ICR_November_2023.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1700819264_ICR_October_2023.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1692940825_ICR_July_2023.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1677212690_ICR_January_2023.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1674532665_ICR_December_2022_(4).pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1671774387_202211131022569150832ICR_October_2022_I.pdf', 'https://ppac.gov.in/download.php?file=rep_studies/1668759843_202211131022569150832ICR_October_2022_I.pdf']
