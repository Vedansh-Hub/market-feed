// Radar: the owner's first list (22 Dec, sent in the Radar thread). Details looked up on company pages the same day and shown to
// the owner to check. Loaded once (meta radar_seed_v); later changes happen on the page itself.
export const RADAR_SEED = Object.freeze([
  ["Hindusthan Insulators & Industries", "India · BSE", "Porcelain insulators and conductors for power lines and railway traction; earlier called Hindusthan Urban Infrastructure"],
  ["Vadilal Industries", "India · NSE, BSE", "Vadilal ice cream, frozen desserts, dairy; frozen fruit, vegetables and ready-to-eat food, also exported to the US"],
  ["E2E Networks", "India · NSE, BSE", "AI cloud: rents Nvidia GPUs to startups, enterprises and government AI projects; Larsen & Toubro is a large shareholder"],
  ["MSTC", "India · NSE, BSE", "Government e-auction company: coal, mineral blocks, scrap, government assets; vehicle scrapping joint venture with Mahindra"],
  ["Cospower Engineering", "India · BSE SME", "Capacitors, harmonic filters, electrical panels and substation work for steel, cement and other factories"],
  ["Afcom Holdings", "India · BSE SME", "Cargo airline from Chennai with Boeing 737 freighters to Colombo, Male, Bangkok, Dubai and Indian cities"],
  ["Prizor Viztech", "India · NSE SME", "CCTV cameras, video recorders and smart TVs, made in Ahmedabad; sells to shops, homes, schools and government"],
  ["Quality Power Electrical Equipments", "India · NSE, BSE", "High-voltage grid equipment: reactors, instrument transformers, HVDC and FACTS gear; owns Endoks (Turkey) and Mehru; big exporter"],
  ["Yash Highvoltage", "India · BSE SME", "Bushings for power transformers (OIP, RIP, RIS), sold to transformer makers and electricity utilities; repairs old ones"],
  ["Sunlite Recycling Industries", "India · NSE SME", "Recycles copper scrap into copper rods, wires, earthing strips and conductors, at Kheda, Gujarat"],
  ["Eimco Elecon", "India · NSE, BSE", "Machines for underground coal and metal mines (loaders, drills, coal haulers); Coal India's companies are key buyers"],
  ["Kalyani Cast-Tech", "India · BSE SME", "Steel and iron castings for railway wagons, and cargo containers for rail freight"],
  ["Apcotex Industries", "India · NSE, BSE", "Synthetic latex and nitrile rubber from styrene, butadiene and acrylonitrile; sold to paper, carpet, tyre, glove and construction firms"],
  ["Modern Insulators", "India · BSE", "Porcelain insulators for power lines, substations and railways; also terry towels"],
  ["Connplex Cinemas", "India · NSE SME", "Builds and franchises small luxury cinemas; earns from fit-outs, tickets and food"],
  ["Macfos", "India · BSE", "Robu.in: online shop for electronics, drone, robotics, battery and 3D-printing parts, many of them imported"],
  ["Valiant Communications", "India · BSE", "Communication, time-synchronisation, grid-protection and cyber-security gear for power utilities, railways and defence; also exports"],
].map(([name, place, about]) => Object.freeze({ name, place, about })));
