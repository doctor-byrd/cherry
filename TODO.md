Priority
    - Need to convert `lucy-charms-playcanvas-script.js` from PlayCanvas to only use Three.js, ideally should make this a generic slot game.
    - Need to determine which entities (if any) should still be migrated from the `old-schema.js` for new version of the application
    - Migrate legacy services in `archive` directory into the new server app
    - blockchain module should contain the EVM (to be renamed ethereum service), deposit service, and withdrawal service
    - New blockchain service should use simply store chain and stablecoin information in the database using the existing system config service

Non-Priority
    - Could use `react-qr-code` library to generate a QR code for EVM wallet addresses
    - We have the `@pydantic/monty` library, should implement a scripting engine module in NestJS application
        - We will need to update the entity to store user python scripts, 
        - We should also define a generic interface that allows developer to define what tools will be exposed to scripting engine bridge at runtime, this allows different engines with different bridge functions exposed. Should do this in a general purpose way
    - We also have the `needle-rs` library, we can use this to create an AI module which will pull a `Needle 2` model, this model can receive user input and execute various application functions as tool calls.
    - We also have the `falkordb` library, our infrastruture uses the `FalkorDB` docker image for Redis, this allows us graph capabilities (we also have our existing pgvector database if needed, but not necessary for now). We likely should build a graph module to interact with our FalcorDB instance.